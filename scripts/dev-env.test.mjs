import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { devEnvFromExample } from "./dev-env.mjs";

const example = readFileSync(new URL("../.env.example", import.meta.url), "utf8");

test("a first .env has no placeholders and leaves the database to pnpm dev", () => {
  const env = devEnvFromExample(example);
  assert.doesNotMatch(env, /replace-with|REPLACE_WITH/);
  assert.doesNotMatch(env, /^DATABASE(_MIGRATION)?_URL=/m);
  assert.match(env, /^ENCRYPTION_KEY=[0-9a-f]{64}$/m);
});

test("each secret is drawn on its own", () => {
  const env = devEnvFromExample(example);
  const secrets = [...env.matchAll(/^(?:BETTER_AUTH_SECRET|SCREEN_PROXY_SECRET)=(.+)$/gm)];
  assert.equal(secrets.length, 2);
  assert.notEqual(secrets[0][1], secrets[1][1]);
});
