import { isRunWaitingOnUser } from "../runs/run-state.js";

/**
 * How a resting avatar notices the person: its eyes follow the pointer, and a bot that wants
 * them (a reply to read, a question waiting, a routine about to run) raises a hand.
 */

/** How far from an avatar the pointer must be, in points, for its eyes to look all the way over. */
export const AVATAR_GAZE_REACH = 160;

/**
 * Where an avatar's eyes look for a pointer `dx`, `dy` points from its centre, from -1 to 1 on
 * each axis. Quarter steps, so a small pointer move changes nothing.
 */
export function avatarGaze(dx: number, dy: number): { x: number; y: number } {
  const ax = Math.abs(dx);
  const ay = Math.abs(dy);
  const reach = Math.max(AVATAR_GAZE_REACH, Math.max(ax, ay) + 0.4 * Math.min(ax, ay));
  const step = (d: number) => Math.round((d / reach) * 4) / 4 || 0;
  return { x: step(dx), y: step(dy) };
}

/** A routine due within this long raises its bot's hand. */
export const AVATAR_BRIEFING_LEAD_MS = 30 * 60_000;
/** A routine stays "about to run" this long past its time, while its run starts. */
const BRIEFING_GRACE_MS = 60_000;

/** When a bot's next active routine runs, in epoch milliseconds, if one is scheduled. */
export function nextBriefingAt(
  routines: readonly { active: boolean; nextRunAt: string | null }[],
): number | undefined {
  let next: number | undefined;
  for (const routine of routines) {
    if (!routine.active || !routine.nextRunAt) continue;
    const at = Date.parse(routine.nextRunAt);
    if (!Number.isNaN(at) && (next === undefined || at < next)) next = at;
  }
  return next;
}

/** A routine at `at` is close enough at `now` to raise its bot's hand: from the lead on. */
export function briefingSoon(at: number | undefined, now: number): boolean {
  return at !== undefined && at > now - BRIEFING_GRACE_MS && at - now <= AVATAR_BRIEFING_LEAD_MS;
}

/** The longest a timer can wait; a longer delay overflows and fires at once. */
const MAX_TIMER_MS = 2 ** 31 - 1;

/**
 * How long a client waits before `briefingSoon` may change for any of `ats`, or null when it
 * never will. A wait past the longest timer is cut short; the client then just asks again.
 */
export function briefingRecheckMs(ats: Iterable<number>, now: number): number | null {
  let next: number | undefined;
  for (const at of ats) {
    for (const edge of [at - AVATAR_BRIEFING_LEAD_MS, at + BRIEFING_GRACE_MS]) {
      if (edge > now && (next === undefined || edge < next)) next = edge;
    }
  }
  return next === undefined ? null : Math.min(next - now, MAX_TIMER_MS);
}

/** A bot raises its hand when its chat is unread, its run waits on the person, or it briefs soon. */
export function avatarRaisesHand(chat: {
  unread?: boolean;
  status?: string | null;
  briefingSoon?: boolean;
}): boolean {
  return Boolean(chat.unread || isRunWaitingOnUser(chat.status) || chat.briefingSoon);
}
