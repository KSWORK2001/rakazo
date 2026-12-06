import { describe, expect, it } from "vitest";
import { botsBelow, chartRelations, managerChoices } from "./bot-chart.js";

// ceo ─┬─ lead ── dev
//      └─ peer
const chart = [
  { id: "ceo", managerBotId: null },
  { id: "lead", managerBotId: "ceo" },
  { id: "dev", managerBotId: "lead" },
  { id: "peer", managerBotId: "ceo" },
];

describe("bot chart", () => {
  it("lists the bots below one, and stops on a loop", () => {
    expect(botsBelow(chart, "ceo")).toEqual(["lead", "peer", "dev"]);
    expect(botsBelow(chart, "dev")).toEqual([]);
    expect(
      botsBelow(
        [
          { id: "a", managerBotId: "b" },
          { id: "b", managerBotId: "a" },
        ],
        "a",
      ),
    ).toEqual(["b"]);
  });

  it("offers every manager except the bot itself and the bots below it", () => {
    expect(managerChoices(chart, "lead").map((row) => row.id)).toEqual(["ceo", "peer"]);
    expect(managerChoices(chart, "dev").map((row) => row.id)).toEqual(["ceo", "lead", "peer"]);
  });

  it("marks a reader's manager and reports", () => {
    expect(chartRelations(chart, { id: "lead", managerBotId: "ceo" })).toEqual([
      { id: "ceo", relation: "manager" },
      { id: "lead" },
      { id: "dev", relation: "report" },
      { id: "peer" },
    ]);
  });
});
