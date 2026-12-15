import { useBriefingNow } from "@rakazo/chat-ui/hooks";
import type { Routine } from "@rakazo/contracts";
import { briefingSoon, nextBriefingAt } from "@rakazo/core";

/**
 * Whether the next of a bot's routines runs soon. Re-read as it crosses into or out of that
 * window, not on a timer.
 */
export function useRoutinesBriefingSoon(routines: readonly Routine[] | undefined): boolean {
  const at = nextBriefingAt(routines ?? []);
  const now = useBriefingNow(at === undefined ? [] : [at]);
  return briefingSoon(at, now);
}
