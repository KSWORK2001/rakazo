import { describe, expect, it } from "vitest";
import {
  AVATAR_BRIEFING_LEAD_MS,
  avatarGaze,
  avatarRaisesHand,
  briefingRecheckMs,
  briefingSoon,
  nextBriefingAt,
} from "./avatar-presence.js";

describe("avatarGaze", () => {
  it("looks ahead at the centre and all the way over at the reach", () => {
    expect(avatarGaze(0, 0)).toEqual({ x: 0, y: 0 });
    expect(avatarGaze(160, 0)).toEqual({ x: 1, y: 0 });
    expect(avatarGaze(-2000, 0)).toEqual({ x: -1, y: 0 });
  });

  it("moves in quarter steps and keeps a diagonal inside the circle", () => {
    expect(avatarGaze(10, 0)).toEqual({ x: 0, y: 0 });
    expect(avatarGaze(80, 0)).toEqual({ x: 0.5, y: 0 });
    expect(avatarGaze(400, 400)).toEqual({ x: 0.75, y: 0.75 });
  });
});

describe("briefings", () => {
  const now = Date.parse("2026-12-13T12:00:00Z");
  const at = (minutes: number) => new Date(now + minutes * 60_000).toISOString();

  it("takes the soonest active scheduled run", () => {
    expect(
      nextBriefingAt([
        { active: true, nextRunAt: at(50) },
        { active: false, nextRunAt: at(5) },
        { active: true, nextRunAt: null },
        { active: true, nextRunAt: at(20) },
      ]),
    ).toBe(now + 20 * 60_000);
    expect(nextBriefingAt([])).toBeUndefined();
  });

  it("is soon from the lead to just past the run, and says how long until that changes", () => {
    const run = now + 40 * 60_000;
    const lead = run - AVATAR_BRIEFING_LEAD_MS;
    expect(briefingSoon(run, now)).toBe(false);
    expect(briefingRecheckMs([run], now)).toBe(lead - now);
    // A timer that fires exactly on the edge already sees the change.
    expect(briefingSoon(run, lead)).toBe(true);
    expect(briefingSoon(run, run + 30_000)).toBe(true);
    expect(briefingSoon(run, run + 60_000)).toBe(false);
    expect(briefingRecheckMs([run], run)).toBe(60_000);
    expect(briefingRecheckMs([], now)).toBeNull();
  });

  it("never asks a timer to wait longer than it can", () => {
    expect(briefingRecheckMs([now + 90 * 24 * 3_600_000], now)).toBe(2 ** 31 - 1);
  });
});

describe("avatarRaisesHand", () => {
  it("raises for an unread chat, a run waiting on the person or a briefing soon", () => {
    expect(avatarRaisesHand({ unread: true })).toBe(true);
    expect(avatarRaisesHand({ status: "waiting_input" })).toBe(true);
    expect(avatarRaisesHand({ briefingSoon: true })).toBe(true);
    expect(avatarRaisesHand({ status: "running" })).toBe(false);
    expect(avatarRaisesHand({})).toBe(false);
  });
});
