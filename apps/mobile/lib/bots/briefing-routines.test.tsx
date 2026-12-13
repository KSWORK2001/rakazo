// @vitest-environment jsdom
import type { Deferred } from "@rakazo/core/test-async";
import { deferred, flush } from "@rakazo/core/test-async";
import { act } from "react";
import type { Root } from "react-dom/client";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { queryClient } from "../query/query";
import { useBotBriefingSoon } from "./briefing-routines";

const state = vi.hoisted(() => ({
  spaceId: "space-a",
  reads: [] as Array<{ proc: string; answer: Deferred<unknown> }>,
}));

vi.mock("../api/api", () => ({
  captureApiRequestContext: async () => ({}),
  currentApiBase: () => "https://example.test",
  selectedSpaceId: () => state.spaceId,
  rpc: (proc: string) => {
    const answer = deferred<unknown>();
    state.reads.push({ proc, answer });
    return answer.promise;
  },
}));
vi.mock("../api/session", () => ({ currentSessionGeneration: () => 1 }));
vi.mock("../api/roster-signals", () => ({ useSpaceChanges: () => undefined }));
vi.mock("expo-router", () => ({ useIsFocused: () => true }));

function Hand() {
  return <p>{useBotBriefingSoon("bot-1", "space-a") ? "raised" : ""}</p>;
}

/** Answers the routine read (one bot alone is read by itself) with a routine 10 minutes away. */
async function answerSoon() {
  const [read] = state.reads;
  expect(read?.proc).toBe("routines/list");
  const nextRunAt = new Date(Date.now() + 10 * 60_000).toISOString();
  await act(async () => {
    read?.answer.resolve([{ active: true, nextRunAt }]);
    // The read settles over a few timers; wait for it, whichever way it ends.
    await vi.waitFor(() => expect(queryClient.isFetching()).toBe(0));
    await flush();
  });
}

let root: Root;
let container: HTMLDivElement;
beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  state.spaceId = "space-a";
  state.reads = [];
  container = document.createElement("div");
  root = createRoot(container);
});
afterEach(() => {
  act(() => root.unmount());
  queryClient.clear();
  vi.unstubAllGlobals();
});

it("raises the hand for a routine its Space answers", async () => {
  await act(async () => {
    root.render(<Hand />);
    await flush();
  });
  await answerSoon();
  expect(container.textContent).toBe("raised");
});

it("drops an answer that lands after the Space changed, caching nothing", async () => {
  await act(async () => {
    root.render(<Hand />);
    await flush();
  });
  state.spaceId = "space-b";
  await answerSoon();
  expect(container.textContent).toBe("");
  expect(queryClient.getQueriesData({}).every(([, data]) => data === undefined)).toBe(true);
});
