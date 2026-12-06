import { randomUUID } from "node:crypto";
import type { PrismaClient } from "@rakazo/db";
import {
  asSystem,
  createDb,
  createRepos,
  provisionMessagingIdentity,
  runAsSystem,
  runAsTenant,
} from "@rakazo/db";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { managedBotIds, moveReportsUp, setBotManager } from "./bot-chart.js";

const url = process.env.DATABASE_URL;
const describePostgres = process.env.VERIFY_DATABASE === "1" && url ? describe : describe.skip;

describePostgres("bot reporting chart (PostgreSQL)", () => {
  let db: ReturnType<typeof createDb>;
  let system: PrismaClient;
  let owner: { userId: string; spaceId: string; botId: string };
  const notify = vi.fn(async () => undefined);

  beforeAll(async () => {
    db = createDb(url!);
    system = asSystem(db.prisma);
    owner = await runAsSystem("chart fixture", () =>
      provisionMessagingIdentity(db.prisma, {
        provider: "email",
        address: `chart-${randomUUID()}@rakazo.test`,
      }),
    );
  });
  afterAll(async () => {
    if (owner) {
      await system.organization.deleteMany({ where: { id: owner.spaceId } });
      await system.user.deleteMany({ where: { id: owner.userId } });
    }
    await db?.prisma.$disconnect();
    await db?.pool.end();
  });

  const tenant = <T>(fn: () => Promise<T>) => runAsTenant(owner, fn);
  const bot = (name: string, managerBotId: string) =>
    tenant(() =>
      createRepos(db.prisma).createBot(
        { userId: owner.userId, spaceId: owner.spaceId, email: "", isDeploymentOwner: false },
        { name, description: "", instructions: "", notifyOnFinish: true, managerBotId },
      ),
    );
  const managerOf = async (id: string) =>
    (await system.bot.findUniqueOrThrow({ where: { id }, select: { managerBotId: true } }))
      .managerBotId;
  const move = (botId: string, managerBotId: string | null, actorBotId?: string) =>
    tenant(() =>
      setBotManager(
        { prisma: db.prisma, notify },
        { spaceId: owner.spaceId, botId, managerBotId, actorBotId },
      ),
    );

  it("keeps reach to the bots below, refuses loops, and moves reports up on archive", async () => {
    const ceo = owner.botId;
    const lead = await bot("Lead", ceo);
    const dev = await bot("Dev", lead.id);

    expect(
      await tenant(() => managedBotIds(db.prisma, { spaceId: owner.spaceId, botId: ceo })),
    ).toBe("all");
    expect(
      await tenant(() => managedBotIds(db.prisma, { spaceId: owner.spaceId, botId: lead.id })),
    ).toEqual(new Set([lead.id, dev.id]));

    expect(await move(ceo, dev.id)).toEqual({ error: expect.stringMatching(/loop/) });
    expect(await move(dev.id, null, lead.id)).toEqual({
      error: "Only a bot that reports to nobody can make a bot top-level.",
    });
    expect(await move(dev.id, ceo)).toEqual({ ok: true });
    expect(await managerOf(dev.id)).toBe(ceo);
    expect(notify).toHaveBeenCalled();
    expect(await move(dev.id, lead.id, ceo)).toEqual({ ok: true });

    // A bot whose reach changed after it looked can no longer archive outside it.
    const peer = await bot("Peer", ceo);
    const intern = await bot("Intern", peer.id);
    expect(
      await tenant(() =>
        db.prisma.$transaction((tx) =>
          moveReportsUp(tx, { id: peer.id, spaceId: owner.spaceId }, lead.id),
        ),
      ),
    ).toBe(false);
    expect(await managerOf(intern.id)).toBe(peer.id);

    await tenant(() =>
      db.prisma.$transaction(async (tx) => {
        await moveReportsUp(tx, { id: lead.id, spaceId: owner.spaceId });
        await tx.bot.update({ where: { id: lead.id }, data: { archivedAt: new Date() } });
      }),
    );
    expect(await managerOf(dev.id)).toBe(ceo);
    // The archived bot keeps its own line, so restoring it puts it back where it was.
    expect(await managerOf(lead.id)).toBe(ceo);
    await expect(bot("Late", lead.id)).rejects.toThrow();
  });
});
