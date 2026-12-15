import type { Routine } from "@rakazo/contracts";
import { createRoutineMentionBatcher, refreshQueriesAfterSignal } from "@rakazo/core";
import { hashKey, useQuery } from "@tanstack/react-query";
import { useIsFocused } from "expo-router";
import { rpc, selectedSpaceId } from "../api/api";
import { useSpaceChanges } from "../api/roster-signals";
import { queryClient, rpcQuery } from "../query/query";
import { useRoutinesBriefingSoon } from "./briefing-soon";

/** Bots whose routines are read at the same moment (a list's rows) share one request. */
const loadRoutines = createRoutineMentionBatcher(
  (botIds, signal) => rpc("routines/listForMentions", { botIds }, { signal }),
  (botId, signal) => rpc("routines/list", { botId }, { signal }),
);

/** A bot's routines, under the same cache key as its routines screen. */
function routinesRead(botId: string) {
  const { queryKey } = rpcQuery("routines/list", { botId });
  const scope = hashKey(queryKey);
  const current = () => hashKey(rpcQuery("routines/list", { botId }).queryKey) === scope;
  return {
    queryKey,
    queryFn: async ({ signal }: { signal: AbortSignal }): Promise<Routine[]> => {
      if (!current()) throw new Error("Space changed");
      const routines = await loadRoutines(botId, signal);
      // Signed out or switched Space meanwhile: the answer belongs to the old one.
      if (!current()) throw new Error("Space changed");
      return routines;
    },
  };
}

/**
 * Whether a bot's next routine runs soon, so its avatar raises a hand. Its routines are read
 * while the screen is in view, and again whenever routines change; only for a bot of the
 * selected Space, which the reads go to.
 */
export function useBotBriefingSoon(botId: string | undefined, spaceId?: string): boolean {
  const inSpace = spaceId === undefined || spaceId === selectedSpaceId();
  const enabled = useIsFocused() && Boolean(botId) && inSpace;
  const read = routinesRead(botId ?? "");
  const { data } = useQuery({ ...read, enabled }, queryClient);
  useSpaceChanges(
    "routines",
    () => refreshQueriesAfterSignal(queryClient, { queryKey: read.queryKey, exact: true }),
    enabled,
  );
  return useRoutinesBriefingSoon(inSpace ? data : undefined);
}
