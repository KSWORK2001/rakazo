// The `.env` a first `pnpm dev` writes from `.env.example`, so a fresh clone starts with no
// editing: each placeholder secret gets its own random value, and the database lines are left
// out so `pnpm dev` runs its own local Postgres.
import { randomBytes } from "node:crypto";

/** Placeholder secrets and the random value each needs. */
const SECRETS = {
  BETTER_AUTH_SECRET: 32,
  ENCRYPTION_KEY: 32,
  SANDBOX_SUPERVISOR_TOKEN: 32,
  SCREEN_PROXY_SECRET: 32,
};
const DATABASE = new Set(["DATABASE_URL", "DATABASE_MIGRATION_URL"]);

export function devEnvFromExample(example, random = (bytes) => randomBytes(bytes).toString("hex")) {
  return example
    .split("\n")
    .map((line) => {
      const name = line.match(/^([A-Z0-9_]+)=/)?.[1];
      if (!name) return line;
      if (DATABASE.has(name)) return `# ${name} is unset, so pnpm dev runs its own local Postgres.`;
      if (name in SECRETS) return `${name}=${random(SECRETS[name])}`;
      return line;
    })
    .join("\n");
}
