import { useTimeout } from "@rakazo/chat-ui/hooks";
import type { Routine } from "@rakazo/contracts";
import { briefingRecheckMs, briefingSoon, nextBriefingAt } from "@rakazo/core";
import { useState } from "react";

/**
 * Whether the next of a bot's routines runs soon. Re-read as it crosses into or out of that
 * window, not on a timer.
 */
export function useRoutinesBriefingSoon(routines: readonly Routine[] | undefined): boolean {
  const at = nextBriefingAt(routines ?? []);
  const [now, setNow] = useState(Date.now);
  const recheckMs = briefingRecheckMs(at === undefined ? [] : [at], now);
  useTimeout(() => setNow(Date.now()), recheckMs, now);
  return briefingSoon(at, now);
}
