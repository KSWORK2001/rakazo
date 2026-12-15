import { randomUUID } from "node:crypto";
import { asSystem, createDb, LocalKeyProvider, provisionMessagingIdentity } from "@rakazo/db";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { CALENDAR_CREATE_TOOL, CALENDAR_LIST_TOOL, OwnCalendar } from "./own-calendar.js";

const url = process.env.VERIFY_DATABASE === "1" && process.env.DATABASE_URL;

describe.skipIf(!url)("own calendar sync", () => {
  let db: ReturnType<typeof createDb>;
  let system: ReturnType<typeof asSystem<typeof db.prisma>>;
  let scope: { spaceId: string; userId: string };
  let installId: string;
  const now = new Date("2026-12-14T12:00:00Z");
  const remote = new Map<string, Record<string, unknown>>();
  let tools: string[] | null;
  const created: Record<string, unknown>[] = [];
  const jobs = { enqueue: vi.fn(), enqueueIn: vi.fn(), cancel: vi.fn() };
  const events = { publishSpaceChange: vi.fn() };

  const installed = {
    mcpToolNames: async () => [{ installId, tools }],
    callInstallTool: async (_id: string, tool: string, args: Record<string, unknown>) => {
      if (tool === CALENDAR_CREATE_TOOL) {
        created.push(args);
        const event = {
          id: args.requestId,
          title: args.title,
          start: args.start,
          end: args.end,
          allDay: args.allDay,
          timeZone: args.timeZone,
          url: `https://calendar.example.test/${String(args.requestId)}`,
        };
        remote.set(String(args.requestId), event);
        return { isError: false, structuredContent: { event } };
      }
      return { isError: false, structuredContent: { events: [...remote.values()] } };
    },
  };

  beforeAll(async () => {
    db = createDb(url as string, {
      keyProvider: new LocalKeyProvider([{ id: "test-key", key: Buffer.alloc(32, 1) }]),
      encryptContent: true,
    });
    system = asSystem(db.prisma);
    const identity = await provisionMessagingIdentity(system, {
      provider: "email",
      address: `own-calendar-${randomUUID()}@example.test`,
    });
    scope = { spaceId: identity.spaceId, userId: identity.userId };
    installId = (
      await system.capabilityInstall.create({
        data: { ...scope, kind: "mcp", name: "Echo", source: "http://127.0.0.1:47631/mcp" },
      })
    ).id;
  });

  beforeEach(async () => {
    await system.calendarEvent.deleteMany({ where: scope });
    await system.calendarSync.deleteMany({ where: scope });
    remote.clear();
    created.length = 0;
    tools = [CALENDAR_LIST_TOOL, CALENDAR_CREATE_TOOL];
  });

  afterAll(async () => {
    if (scope) await system.user.delete({ where: { id: scope.userId } });
    if (db) await db.pool.end();
  });

  const calendar = () =>
    new OwnCalendar({ prisma: db.prisma, installed, jobs, events, now: () => now });
  const draft = {
    title: "Dentist",
    timing: {
      allDay: false as const,
      start: "2026-12-15T09:00:00.000Z",
      end: "2026-12-15T10:00:00.000Z",
      timeZone: "Europe/Paris",
    },
  };

  it("sends an event made here once, under the id it was given, then mirrors the app", async () => {
    remote.set("standup", {
      id: "standup",
      title: "Standup",
      start: "2026-12-16T09:00:00+01:00",
      end: "2026-12-16T09:15:00+01:00",
      allDay: false,
    });
    const own = calendar();
    const event = await own.create(scope, draft);
    expect(event).toMatchObject({ pending: true, start: "2026-12-15T10:00:00+01:00" });

    expect(await own.sync(scope)).toEqual({ retry: false });
    expect(await own.sync(scope)).toEqual({ retry: false });
    expect(created).toEqual([
      expect.objectContaining({ requestId: event.id, start: "2026-12-15T10:00:00+01:00" }),
    ]);

    const { events: shown, sync } = await own.upcoming(scope);
    expect(sync).toEqual({
      linked: true,
      appName: "Echo",
      writable: true,
      syncedAt: now.getTime(),
    });
    expect(shown.map(({ title, pending }) => [title, pending])).toEqual([
      ["Dentist", false],
      ["Standup", false],
    ]);

    remote.delete("standup");
    await own.sync(scope);
    expect((await own.upcoming(scope)).events.map(({ title }) => title)).toEqual(["Dentist"]);
  });

  it("keeps an event here while the app does not accept new ones", async () => {
    tools = [CALENDAR_LIST_TOOL];
    const own = calendar();
    await own.create(scope, draft);
    expect(await own.sync(scope)).toEqual({ retry: false });
    expect(created).toEqual([]);
    const { events: shown, sync } = await own.upcoming(scope);
    expect(sync).toMatchObject({ linked: true, writable: false });
    expect(shown).toEqual([expect.objectContaining({ title: "Dentist", pending: true })]);
  });

  it("stays linked and says so when the app cannot be reached", async () => {
    const own = calendar();
    await own.sync(scope);
    tools = null;
    await own.create(scope, draft);
    expect(await own.sync(scope)).toEqual({ retry: true });
    expect((await own.upcoming(scope)).sync).toMatchObject({
      linked: true,
      writable: true,
      error: "The linked calendar app can't be reached.",
    });
  });
});
