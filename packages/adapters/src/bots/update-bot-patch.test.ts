import { describe, expect, it } from "vitest";
import {
  ChildBotSettingsSchema,
  parseBotSettingsPatch,
  parseUpdateBotPatch,
} from "./update-bot-patch.js";

describe("update_bot", () => {
  it("never lets a bot give itself or another bot board access", () => {
    expect(parseUpdateBotPatch({ name: "Chief", boardWrite: true })).toEqual({
      patch: { name: "Chief" },
    });
    expect(
      parseBotSettingsPatch(
        { replyMode: "chat", boardWrite: true },
        { id: "bot-1", disabledBuiltinTools: [] },
      ),
    ).toEqual({ patch: { replyMode: "chat" } });
    // What a manager bot applies to a bot below it.
    expect(ChildBotSettingsSchema.safeParse({ boardWrite: true }).success).toBe(false);
  });
});
