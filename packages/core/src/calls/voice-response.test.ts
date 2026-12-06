import { expect, it } from "vitest";
import { TRANSCRIBER_RETRY_AFTER_MS, transcriberFallback } from "./voice-response.js";

it("falls back after a transcriber failure, then tries the transcriber again", () => {
  let now = 1_000;
  const fallback = transcriberFallback(() => now);
  expect(fallback.active).toBe(false);
  fallback.fail();
  expect(fallback.active).toBe(true);
  now += TRANSCRIBER_RETRY_AFTER_MS - 1;
  expect(fallback.active).toBe(true);
  now += 1;
  expect(fallback.active).toBe(false);
});
