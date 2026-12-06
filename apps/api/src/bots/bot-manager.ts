import { setBotManager } from "@rakazo/adapters";
import { ClientError } from "@rakazo/core";
import type { RouterDeps } from "../router.js";

/** A person sets who a bot reports to (null: nobody); a refused change is the caller's error. */
export async function updateBotManager(
  deps: Pick<RouterDeps, "prisma" | "events">,
  spaceId: string,
  botId: string,
  managerBotId: string | null,
): Promise<void> {
  const set = await setBotManager(
    { prisma: deps.prisma, notify: (threadId, seq) => deps.events.notify(threadId, seq) },
    { spaceId, botId, managerBotId },
  );
  if ("error" in set) throw new ClientError("BAD_REQUEST", set.error);
}
