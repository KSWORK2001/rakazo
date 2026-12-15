import type { ListSearchOptions } from "@rakazo/core";
import { briefingRecheckMs, listSearch } from "@rakazo/core";
import { useEffect, useEffectEvent, useState } from "react";

/**
 * Calls `callback` once, `ms` after mount. A new `ms` or `restartKey` starts the wait again and
 * `null` cancels it; the latest callback runs, and nothing runs after unmount.
 */
export function useTimeout(callback: () => void, ms: number | null, restartKey?: unknown): void {
  const fire = useEffectEvent(callback);
  useEffect(() => {
    if (ms === null) return;
    const timer = setTimeout(() => fire(), ms);
    return () => clearTimeout(timer);
  }, [ms, restartKey]);
}

/**
 * `Date.now()`, refreshed only when a routine at one of `ats` crosses into or out of the
 * window that raises its bot's hand (`briefingSoon`), or when `ats` itself changes, not on a
 * timer.
 */
export function useBriefingNow(ats: readonly number[]): number {
  const key = ats.join(" ");
  const [clock, setClock] = useState(() => ({ key, now: Date.now() }));
  // A routine added or moved since the last refresh is measured from now, not from then.
  if (clock.key !== key) setClock({ key, now: Date.now() });
  useTimeout(
    () => setClock({ key, now: Date.now() }),
    briefingRecheckMs(ats, clock.now),
    clock.now,
  );
  return clock.now;
}

/** `Date.now()`, refreshed every `ms` while it is not `null` and at once when it resumes. */
export function useNow(ms: number | null): number {
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    if (ms === null) return;
    setNow(Date.now());
    const timer = setInterval(() => setNow(Date.now()), ms);
    return () => clearInterval(timer);
  }, [ms]);
  return now;
}

/** Whole seconds since this component first saw the current `key`, ticking while `running`. */
export function useSecondsSince(key: unknown, running: boolean): number {
  const [since, setSince] = useState(() => ({ key, at: Date.now() }));
  if (!Object.is(since.key, key)) setSince({ key, at: Date.now() });
  const now = useNow(running ? 1000 : null);
  return Math.max(0, Math.floor((now - since.at) / 1000));
}

/** A list filtered by a search box's query, with the query state the box binds to. */
export function useListSearch<T>(items: readonly T[], options: ListSearchOptions<T>) {
  const [query, setQuery] = useState("");
  return { query, setQuery, ...listSearch(items, query, options) };
}
