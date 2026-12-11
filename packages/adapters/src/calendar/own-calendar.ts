import { randomBytes, randomUUID } from "node:crypto";
import type { AdapterContext, BackgroundJob, JobPublisher } from "@rakazo/adapter-kit";
import type { OwnCalendarDraft, OwnCalendarEvent, OwnCalendarSync } from "@rakazo/contracts";
import type { PrismaClient, ThreadEvents } from "@rakazo/db";
import { runAsTenant } from "@rakazo/db";
import { bestEffort } from "@rakazo/logging";
import { z } from "zod";
import type { InstalledConnectorProvider } from "../integrations/installed-connectors.js";

/** The tools a connected calendar app offers for the person's own calendar to sync with. */
export const CALENDAR_LIST_TOOL = "calendar_list_events";
export const CALENDAR_CREATE_TOOL = "calendar_create_event";

const DAY_MS = 86_400_000;
/** The synced window: yesterday through two months ahead, inside the app's 62-day limit. */
const WINDOW_BACK_MS = DAY_MS;
const WINDOW_AHEAD_MS = 60 * DAY_MS;
/** A read starts a sync when the last one is older than this. */
const STALE_MS = 60_000;
const CALL_TIMEOUT_MS = 30_000;
const BACKUP_DELAY_MS = 3 * CALL_TIMEOUT_MS;
const MAX_SYNC_ATTEMPTS = 12;
const MAX_UPCOMING = 500;

type Scope = { spaceId: string; userId: string };
type EventRow = {
  externalId: string;
  title: string;
  startsAt: Date;
  endsAt: Date;
  allDay: boolean;
  timeZone: string | null;
  location: string | null;
  notes: string | null;
  url: string | null;
  pending: boolean;
};

const syncKey = ({ spaceId, userId }: Scope) => `calendar-sync:${spaceId}:${userId}`;

export function calendarSyncJob(scope: Scope, backup = false): BackgroundJob {
  return {
    name: "calendar.sync",
    payload: { spaceId: scope.spaceId, userId: scope.userId },
    replaceKey: syncKey(scope),
    availableAt: backup ? new Date(Date.now() + BACKUP_DELAY_MS) : undefined,
    maxAttempts: MAX_SYNC_ATTEMPTS,
  };
}

const RemoteEvent = z.object({
  id: z.string().min(1).max(1024),
  title: z.string().max(1_000),
  start: z.string(),
  end: z.string(),
  allDay: z.boolean(),
  timeZone: z.string().max(100).optional(),
  location: z.string().max(1_000).optional(),
  notes: z.string().max(8_000).optional(),
  url: z.string().max(2_000).optional(),
});
type RemoteEvent = z.infer<typeof RemoteEvent>;

const ToolResult = z.object({
  isError: z.boolean().optional(),
  structuredContent: z.unknown().optional(),
  content: z.array(z.object({ type: z.string(), text: z.string().optional() })).optional(),
});

/** A Google-compatible event id: 32 characters of base32hex. */
export function newCalendarEventId(): string {
  const alphabet = "0123456789abcdefghijklmnopqrstuv";
  let bits = 0n;
  for (const byte of randomBytes(20)) bits = (bits << 8n) | BigInt(byte);
  let id = "";
  for (let index = 0; index < 32; index += 1) {
    id = alphabet[Number(bits & 31n)] + id;
    bits >>= 5n;
  }
  return id;
}

const instant = (value: string, allDay: boolean) => new Date(allDay ? `${value}T00:00:00Z` : value);

function rowFromRemote(event: RemoteEvent): EventRow | undefined {
  const startsAt = instant(event.start, event.allDay);
  const endsAt = instant(event.end, event.allDay);
  if (Number.isNaN(startsAt.getTime()) || Number.isNaN(endsAt.getTime())) return undefined;
  return {
    externalId: event.id,
    title: event.title.trim() || "Untitled",
    startsAt,
    endsAt,
    allDay: event.allDay,
    timeZone: event.timeZone ?? null,
    location: event.location ?? null,
    notes: event.notes ?? null,
    url: event.url ?? null,
    pending: false,
  };
}

/** The ISO form a row's start or end is shown and sent in. */
function edge(at: Date, allDay: boolean, timeZone: string | null): string {
  if (allDay) return at.toISOString().slice(0, 10);
  if (!timeZone) return at.toISOString();
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat("en-US", {
      timeZone,
      hourCycle: "h23",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
      timeZoneName: "longOffset",
    })
      .formatToParts(at)
      .map(({ type, value }) => [type, value]),
  );
  const offset = parts.timeZoneName?.replace("GMT", "") || "+00:00";
  return `${parts.year}-${parts.month}-${parts.day}T${parts.hour}:${parts.minute}:${parts.second}${offset}`;
}

export function toOwnCalendarEvent(row: EventRow): OwnCalendarEvent {
  return {
    id: row.externalId,
    title: row.title,
    start: edge(row.startsAt, row.allDay, row.timeZone),
    end: edge(row.endsAt, row.allDay, row.timeZone),
    allDay: row.allDay,
    ...(row.timeZone ? { timeZone: row.timeZone } : {}),
    ...(row.location ? { location: row.location } : {}),
    ...(row.notes ? { notes: row.notes } : {}),
    ...(row.url ? { url: row.url } : {}),
    pending: row.pending,
  };
}

const sameRow = (a: EventRow, b: EventRow) =>
  a.title === b.title &&
  a.startsAt.getTime() === b.startsAt.getTime() &&
  a.endsAt.getTime() === b.endsAt.getTime() &&
  a.allDay === b.allDay &&
  a.timeZone === b.timeZone &&
  a.location === b.location &&
  a.notes === b.notes &&
  a.url === b.url &&
  a.pending === b.pending;

const eventSelect = {
  externalId: true,
  title: true,
  startsAt: true,
  endsAt: true,
  allDay: true,
  timeZone: true,
  location: true,
  notes: true,
  url: true,
  pending: true,
} as const;

/** What a sync left: events still waiting for an app that should take them. */
type SyncOutcome = { retry: boolean };

/**
 * The person's own calendar: events kept here, in sync with the one connected app that offers
 * calendar tools. It reaches nothing else, so with no app linked it is a calendar on its own.
 */
export class OwnCalendar {
  private readonly running = new Map<string, Promise<SyncOutcome>>();

  constructor(
    private readonly deps: {
      prisma: PrismaClient;
      installed: Pick<InstalledConnectorProvider, "mcpToolNames" | "callInstallTool">;
      jobs: Pick<JobPublisher, "enqueue" | "enqueueIn" | "cancel">;
      events: Pick<ThreadEvents, "publishSpaceChange">;
      now?: () => Date;
    },
  ) {}

  private now() {
    return this.deps.now?.() ?? new Date();
  }

  /** Events from yesterday on, and how syncing stands. Starts a sync when the last is stale. */
  async upcoming(scope: Scope): Promise<{ events: OwnCalendarEvent[]; sync: OwnCalendarSync }> {
    const { rows, state } = await runAsTenant(scope, async () => ({
      rows: await this.deps.prisma.calendarEvent.findMany({
        where: { ...scope, endsAt: { gt: new Date(this.now().getTime() - WINDOW_BACK_MS) } },
        orderBy: [{ startsAt: "asc" }, { id: "asc" }],
        take: MAX_UPCOMING,
        select: eventSelect,
      }),
      state: await this.deps.prisma.calendarSync.findUnique({
        where: { spaceId_userId: scope },
        include: { install: { select: { name: true } } },
      }),
    }));
    if (!state?.syncedAt || this.now().getTime() - state.syncedAt.getTime() > STALE_MS)
      this.start(scope);
    return {
      events: rows.map(toOwnCalendarEvent),
      sync: {
        linked: Boolean(state?.installId),
        ...(state?.install ? { appName: state.install.name } : {}),
        writable: state?.writable ?? false,
        ...(state?.syncedAt ? { syncedAt: state.syncedAt.getTime() } : {}),
        ...(state?.error ? { error: state.error } : {}),
      },
    };
  }

  /** Events overlapping a window, synced first when the last sync is stale. For bots. */
  async between(scope: Scope, from: Date, to: Date, limit: number) {
    const state = await runAsTenant(scope, () =>
      this.deps.prisma.calendarSync.findUnique({ where: { spaceId_userId: scope } }),
    );
    if (!state?.syncedAt || this.now().getTime() - state.syncedAt.getTime() > STALE_MS)
      // A failed sync is recorded on the calendar; the bot reads what is kept here.
      await bestEffort("sync own calendar before reading it", this.sync(scope));
    const rows = await runAsTenant(scope, () =>
      this.deps.prisma.calendarEvent.findMany({
        where: { ...scope, startsAt: { lt: to }, endsAt: { gt: from } },
        orderBy: [{ startsAt: "asc" }, { id: "asc" }],
        take: limit + 1,
        select: eventSelect,
      }),
    );
    return { events: rows.slice(0, limit).map(toOwnCalendarEvent), truncated: rows.length > limit };
  }

  /** Keep a new event here at once, then hand it to the linked app; a backup job covers a crash. */
  async create(scope: Scope, draft: OwnCalendarDraft): Promise<OwnCalendarEvent> {
    const { timing } = draft;
    const row = await runAsTenant(scope, () =>
      this.deps.prisma.$transaction(async (tx) => {
        const created = await tx.calendarEvent.create({
          data: {
            ...scope,
            externalId: newCalendarEventId(),
            title: draft.title,
            startsAt: instant(timing.start, timing.allDay),
            endsAt: instant(timing.end, timing.allDay),
            allDay: timing.allDay,
            timeZone: timing.timeZone,
            location: draft.location?.trim() || null,
            notes: draft.notes?.trim() || null,
            pending: true,
          },
          select: eventSelect,
        });
        await this.deps.jobs.enqueueIn(tx, calendarSyncJob(scope, true));
        return created;
      }),
    );
    void this.deps.events.publishSpaceChange?.(scope.spaceId, "calendar");
    this.start(scope);
    return toOwnCalendarEvent(row);
  }

  /** Sync now in this process; the keyed job takes over only if it fails. */
  start(scope: Scope): void {
    void bestEffort(
      "sync own calendar",
      (async () => {
        const { retry } = await this.sync(scope).catch(() => ({ retry: true }));
        if (retry) await this.deps.jobs.enqueue(calendarSyncJob(scope));
        else await this.deps.jobs.cancel(syncKey(scope));
      })(),
    );
  }

  /** The backup job: throws, so the queue backs off, while events still wait for a reachable app. */
  async syncJob(scope: Scope): Promise<void> {
    const { retry } = await this.sync(scope);
    if (retry) throw new Error("Calendar events are still waiting for the linked app");
  }

  /** One sync per person at a time in this process; a second caller shares the first. */
  sync(scope: Scope): Promise<SyncOutcome> {
    const key = syncKey(scope);
    const running = this.running.get(key);
    if (running) return running;
    const work = runAsTenant(scope, () => this.syncOnce(scope)).finally(() =>
      this.running.delete(key),
    );
    this.running.set(key, work);
    return work;
  }

  private context(scope: Scope): AdapterContext {
    return {
      ...scope,
      operationId: randomUUID(),
      traceId: randomUUID(),
      signal: AbortSignal.timeout(CALL_TIMEOUT_MS),
    };
  }

  /** The install to sync with: the one linked before while it still offers the list tool,
   * otherwise the first that does. A linked app that cannot be reached stays linked. */
  private async findLink(scope: Scope, installId: string | null) {
    if (installId) {
      const [previous] = await this.deps.installed.mcpToolNames(this.context(scope), installId);
      if (previous && (previous.tools === null || previous.tools.includes(CALENDAR_LIST_TOOL)))
        return previous;
    }
    const installs = await this.deps.installed.mcpToolNames(this.context(scope));
    return installs.find(({ tools }) => tools?.includes(CALENDAR_LIST_TOOL));
  }

  private async call(scope: Scope, installId: string, tool: string, args: object) {
    const result = ToolResult.parse(
      await this.deps.installed.callInstallTool(
        installId,
        tool,
        args as Record<string, unknown>,
        this.context(scope),
      ),
    );
    if (result.isError) {
      const text = result.content?.find(({ text }) => text)?.text?.slice(0, 300);
      throw new Error(text || "The calendar app refused the request");
    }
    return result.structuredContent;
  }

  private async syncOnce(scope: Scope): Promise<SyncOutcome> {
    const { prisma } = this.deps;
    const before = await prisma.calendarSync.findUnique({ where: { spaceId_userId: scope } });
    const link = await this.findLink(scope, before?.installId ?? null);
    // An app that cannot be reached keeps what it last allowed, so its waiting events retry.
    const writable =
      link?.tools === null
        ? (before?.writable ?? false)
        : Boolean(link?.tools.includes(CALENDAR_CREATE_TOOL));
    let error: string | null = null;
    let changed = false;

    if (link && link.tools === null) error = "The linked calendar app can't be reached.";

    const pending = await prisma.calendarEvent.findMany({
      where: { ...scope, pending: true },
      orderBy: { createdAt: "asc" },
      select: eventSelect,
    });
    if (link?.tools && writable) {
      for (const row of pending) {
        try {
          const sent = await this.call(scope, link.installId, CALENDAR_CREATE_TOOL, {
            requestId: row.externalId,
            title: row.title,
            start: toOwnCalendarEvent(row).start,
            end: toOwnCalendarEvent(row).end,
            allDay: row.allDay,
            timeZone: row.timeZone ?? "UTC",
            ...(row.location ? { location: row.location } : {}),
            ...(row.notes ? { notes: row.notes } : {}),
          });
          const parsed = z.object({ event: RemoteEvent }).safeParse(sent);
          const remote = parsed.success ? rowFromRemote(parsed.data.event) : undefined;
          await prisma.calendarEvent.updateMany({
            where: { ...scope, externalId: row.externalId },
            data: { pending: false, ...(remote?.url ? { url: remote.url } : {}) },
          });
          changed = true;
        } catch (cause) {
          error = cause instanceof Error ? cause.message : "Couldn't add an event to the app.";
          break;
        }
      }
    }

    if (link?.tools) {
      const now = this.now().getTime();
      const from = new Date(now - WINDOW_BACK_MS);
      const to = new Date(now + WINDOW_AHEAD_MS);
      try {
        const listed = z.object({ events: z.array(z.unknown()).max(5_000) }).parse(
          await this.call(scope, link.installId, CALENDAR_LIST_TOOL, {
            from: from.toISOString(),
            to: to.toISOString(),
          }),
        );
        const remote = listed.events.flatMap((value) => {
          const parsed = RemoteEvent.safeParse(value);
          const row = parsed.success ? rowFromRemote(parsed.data) : undefined;
          return row ? [row] : [];
        });
        if (await this.apply(scope, remote, from, to)) changed = true;
      } catch (cause) {
        error ??= cause instanceof Error ? cause.message : "Couldn't read the app's calendar.";
      }
    }

    const state = {
      installId: link?.installId ?? null,
      writable,
      error,
      syncedAt: this.now(),
    };
    await prisma.calendarSync.upsert({
      where: { spaceId_userId: scope },
      create: { ...scope, ...state },
      update: state,
    });
    if (
      changed ||
      before?.installId !== state.installId ||
      before?.writable !== state.writable ||
      before?.error !== state.error
    )
      void this.deps.events.publishSpaceChange?.(scope.spaceId, "calendar");

    const waiting = await prisma.calendarEvent.count({ where: { ...scope, pending: true } });
    return { retry: waiting > 0 && Boolean(link) && writable };
  }

  /** Mirror the app's events over the window; events made here and not yet sent stay. */
  private async apply(scope: Scope, remote: EventRow[], from: Date, to: Date): Promise<boolean> {
    const { prisma } = this.deps;
    const kept = await prisma.calendarEvent.findMany({
      where: { ...scope, startsAt: { lt: to }, endsAt: { gt: from } },
      select: eventSelect,
    });
    const keptById = new Map(kept.map((row) => [row.externalId, row]));
    const remoteIds = new Set(remote.map(({ externalId }) => externalId));
    const writes = remote.filter((row) => {
      const current = keptById.get(row.externalId);
      return !current || !sameRow(current, row);
    });
    const gone = kept
      .filter((row) => !row.pending && !remoteIds.has(row.externalId))
      .map(({ externalId }) => externalId);
    if (!writes.length && !gone.length) return false;
    await prisma.$transaction(async (tx) => {
      for (const row of writes)
        await tx.calendarEvent.upsert({
          where: { spaceId_userId_externalId: { ...scope, externalId: row.externalId } },
          create: { ...scope, ...row },
          update: row,
        });
      if (gone.length)
        await tx.calendarEvent.deleteMany({ where: { ...scope, externalId: { in: gone } } });
    });
    return true;
  }
}
