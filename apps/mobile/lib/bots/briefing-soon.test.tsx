// @vitest-environment jsdom
import type { Routine } from "@rakazo/contracts";
import { act } from "react";
import type { Root } from "react-dom/client";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { useRoutinesBriefingSoon } from "./briefing-soon";

const MINUTE = 60_000;
const START = Date.parse("2026-01-05T08:00:00Z");
// The routine runs 31 minutes in: just outside the window at first.
const ROUTINES = [
  { active: true, nextRunAt: new Date(START + 31 * MINUTE).toISOString() },
] as Routine[];

function Soon() {
  return <p>{useRoutinesBriefingSoon(ROUTINES) ? "soon" : ""}</p>;
}

let root: Root;
let container: HTMLDivElement;
beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(START);
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  container = document.createElement("div");
  root = createRoot(container);
});
afterEach(() => {
  act(() => root.unmount());
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

it("raises a bot's hand as its routine comes within 30 minutes, and lowers it once it has run", () => {
  act(() => root.render(<Soon />));
  expect(container.textContent).toBe("");
  act(() => vi.advanceTimersByTime(MINUTE + 1));
  expect(container.textContent).toBe("soon");
  act(() => vi.advanceTimersByTime(31 * MINUTE));
  expect(container.textContent).toBe("");
});
