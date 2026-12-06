import type { ChartRow } from "@rakazo/core";
import { botsBelow } from "@rakazo/core";
import type { Prisma, PrismaClient } from "@rakazo/db";
import { appendEventInTransaction, THREAD_LOCK_TRANSACTION_OPTIONS } from "@rakazo/db";
import { getLogger } from "@rakazo/logging";
import { advisoryLock } from "../locks/advisory-lock.js";

/** Every change to a space's reporting lines holds this lock, so two changes cannot make a loop. */
const CHART_LOCK = "bot-chart";

export const NOT_IN_CHART = "That bot is not an active bot in this space.";

/**
 * The bots `caller` may manage: every bot in the space when it reports to nobody, otherwise
 * itself and the bots below it. "all" means the whole space.
 */
export async function managedBotIds(
  prisma: PrismaClient | Prisma.TransactionClient,
  caller: { spaceId: string; botId: string },
): Promise<"all" | Set<string>> {
  const self = await prisma.bot.findFirst({
    where: { id: caller.botId, spaceId: caller.spaceId },
    select: { managerBotId: true },
  });
  if (self && !self.managerBotId) return "all";
  if (!self) return new Set();
  // Archived bots keep their manager, so a retry can still reach a bot it just archived.
  // shortcut: reads every bot's reporting line in the space; use a recursive query if spaces reach thousands of bots.
  const rows = await prisma.bot.findMany({
    where: { spaceId: caller.spaceId },
    select: { id: true, managerBotId: true },
  });
  return new Set([caller.botId, ...botsBelow(rows, caller.botId)]);
}

/**
 * Why `change` would break the chart of the active bots in `rows`, if it would. With
 * `actorBotId`, a bot is asking: it cannot move itself, and one that has a manager may only move
 * the bots below it, under itself or a bot below it.
 */
export function managerChangeRefusal(
  rows: readonly ChartRow[],
  change: { botId: string; managerBotId: string | null; actorBotId?: string },
): string | undefined {
  const byId = new Map(rows.map((row) => [row.id, row]));
  if (!byId.has(change.botId)) return NOT_IN_CHART;
  if (change.actorBotId !== undefined) {
    const actor = byId.get(change.actorBotId);
    if (!actor) return NOT_IN_CHART;
    if (actor.id === change.botId) return "You cannot change who you report to.";
    if (actor.managerBotId) {
      const reach = new Set([actor.id, ...botsBelow(rows, actor.id)]);
      if (!reach.has(change.botId)) return "You can only move the bots below you.";
      if (change.managerBotId === null)
        return "Only a bot that reports to nobody can make a bot top-level.";
      if (!reach.has(change.managerBotId))
        return "A bot below you can only report to you or to a bot below you.";
    }
  }
  if (change.managerBotId === null) return undefined;
  if (change.managerBotId === change.botId) return "A bot cannot report to itself.";
  if (!byId.has(change.managerBotId)) return NOT_IN_CHART;
  if (botsBelow(rows, change.botId).includes(change.managerBotId))
    return "That manager is below this bot in the chart, so the change would make a loop.";
  return undefined;
}

/** The active bots of a space and who each reports to. */
export function activeChart(
  prisma: PrismaClient | Prisma.TransactionClient,
  spaceId: string,
): Promise<ChartRow[]> {
  return prisma.bot.findMany({
    where: { spaceId, archivedAt: null },
    select: { id: true, managerBotId: true },
  });
}

/**
 * Sets who `botId` reports to (null: nobody) and tells its clients. `expectedManagerBotId`
 * refuses the change when another one landed first.
 */
export async function setBotManager(
  deps: { prisma: PrismaClient; notify: (threadId: string, seq: number) => Promise<void> },
  input: {
    spaceId: string;
    botId: string;
    managerBotId: string | null;
    actorBotId?: string;
    expectedManagerBotId?: string | null;
  },
): Promise<{ ok: true } | { error: string }> {
  type Committed = { error: string } | { threadId: string; seq: number } | null;
  const committed = await deps.prisma.$transaction(async (tx): Promise<Committed> => {
    await advisoryLock(tx, CHART_LOCK, input.spaceId);
    const target = await tx.bot.findFirst({
      where: { id: input.botId, spaceId: input.spaceId, archivedAt: null },
      select: {
        name: true,
        description: true,
        managerBotId: true,
        thread: { select: { id: true } },
      },
    });
    if (!target?.thread) return { error: NOT_IN_CHART };
    if (
      input.expectedManagerBotId !== undefined &&
      target.managerBotId !== input.expectedManagerBotId
    )
      return { error: "That bot's manager changed meanwhile; read it again." };
    const refusal = managerChangeRefusal(await activeChart(tx, input.spaceId), input);
    if (refusal) return { error: refusal };
    if (target.managerBotId === input.managerBotId) return null;
    // Event appends lock the thread; every writer takes it before the bot row.
    await tx.$queryRaw`SELECT id FROM threads WHERE id = ${target.thread.id} FOR UPDATE`;
    await tx.bot.update({
      where: { id: input.botId },
      data: { managerBotId: input.managerBotId },
    });
    const event = await appendEventInTransaction(tx, {
      spaceId: input.spaceId,
      threadId: target.thread.id,
      botId: input.botId,
      type: "bot.updated",
      payload: { botId: input.botId, name: target.name, description: target.description },
    });
    return { threadId: target.thread.id, seq: event.seq };
  }, THREAD_LOCK_TRANSACTION_OPTIONS);
  if (committed && "error" in committed) return committed;
  if (committed)
    await deps
      .notify(committed.threadId, committed.seq)
      .catch((error) => getLogger().error("manager change realtime notification", error));
  return { ok: true };
}

/**
 * Inside the archiving transaction: the bot's reports now report to its manager. With
 * `actorBotId`, returns false and changes nothing when that bot no longer manages `bot`.
 */
export async function moveReportsUp(
  tx: Prisma.TransactionClient,
  bot: { id: string; spaceId: string },
  actorBotId?: string,
): Promise<boolean> {
  await advisoryLock(tx, CHART_LOCK, bot.spaceId);
  if (actorBotId) {
    // The caller's reach was read before the lock; a manager change may have landed since.
    const managed = await managedBotIds(tx, { spaceId: bot.spaceId, botId: actorBotId });
    if (managed !== "all" && !managed.has(bot.id)) return false;
  }
  await tx.$executeRaw`
    UPDATE bots SET "managerBotId" = (SELECT "managerBotId" FROM bots WHERE id = ${bot.id}),
      "updatedAt" = now()
    WHERE "managerBotId" = ${bot.id}`;
  return true;
}
