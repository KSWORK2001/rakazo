import { useTimeout } from "@rakazo/chat-ui/hooks";
import type { Routine } from "@rakazo/contracts";
import { briefingRecheckMs, briefingSoon, nextBriefingAt } from "@rakazo/core";
import { useQueries } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import { queryClient, useSpaceQueries } from "../query/query";

function routineLists(results: Array<{ data?: Routine[] }>) {
  return results.map((result) => result.data);
}

/**
 * Which of `botIds` have a routine about to run, so their avatars raise a hand. Reads the
 * routines the composer already loads, and re-reads when a bot crosses into or out of the
 * window, not on a timer.
 */
export function useBriefingSoon(botIds: readonly string[]): ReadonlySet<string> {
  const queries = useSpaceQueries();
  const lists = useQueries(
    {
      queries: botIds.map((botId) => ({
        ...queries.routines.list.queryOptions({ input: { botId } }),
        enabled: false,
      })),
      combine: routineLists,
    },
    queryClient,
  );
  const nextRuns = useMemo(
    () =>
      botIds.flatMap((botId, index) => {
        const at = nextBriefingAt(lists[index] ?? []);
        return at === undefined ? [] : [[botId, at] as const];
      }),
    [botIds, lists],
  );
  const [now, setNow] = useState(Date.now);
  const recheckMs = briefingRecheckMs(
    nextRuns.map(([, at]) => at),
    now,
  );
  useTimeout(() => setNow(Date.now()), recheckMs, now);
  return useMemo(
    () => new Set(nextRuns.filter(([, at]) => briefingSoon(at, now)).map(([botId]) => botId)),
    [nextRuns, now],
  );
}
