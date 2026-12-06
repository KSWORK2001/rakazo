import { describe, expect, it } from "vitest";
import { managerChangeRefusal, NOT_IN_CHART } from "./bot-chart.js";

// ceo ─┬─ lead ── dev
//      └─ peer
const chart = [
  { id: "ceo", managerBotId: null },
  { id: "lead", managerBotId: "ceo" },
  { id: "dev", managerBotId: "lead" },
  { id: "peer", managerBotId: "ceo" },
];

describe("managerChangeRefusal", () => {
  const refusal = (botId: string, managerBotId: string | null, actorBotId?: string) =>
    managerChangeRefusal(chart, { botId, managerBotId, actorBotId });

  it("refuses a loop or a missing bot, whoever asks", () => {
    expect(refusal("lead", "lead")).toBe("A bot cannot report to itself.");
    expect(refusal("ceo", "dev")).toMatch(/loop/);
    expect(refusal("lead", "gone")).toBe(NOT_IN_CHART);
    expect(refusal("gone", null)).toBe(NOT_IN_CHART);
    expect(refusal("dev", "peer")).toBeUndefined();
  });

  it("lets a top-level bot move any other bot anywhere, including to the top", () => {
    expect(refusal("peer", "dev", "ceo")).toBeUndefined();
    expect(refusal("dev", null, "ceo")).toBeUndefined();
    expect(refusal("ceo", "lead", "ceo")).toBe("You cannot change who you report to.");
  });

  it("keeps a managed bot to the bots below it", () => {
    expect(refusal("dev", "lead", "lead")).toBeUndefined();
    expect(refusal("lead", "peer", "lead")).toBe("You cannot change who you report to.");
    expect(refusal("peer", "lead", "lead")).toBe("You can only move the bots below you.");
    expect(refusal("dev", "peer", "lead")).toBe(
      "A bot below you can only report to you or to a bot below you.",
    );
    expect(refusal("dev", null, "lead")).toBe(
      "Only a bot that reports to nobody can make a bot top-level.",
    );
  });
});
