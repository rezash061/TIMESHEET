import { execFileSync } from "node:child_process";
import { loadEnv } from "../../scripts/env";

/** Rebuilds the dedicated test database from migrations and the sandbox seed once per run. */
export default function setup() {
  loadEnv();
  const url = process.env.TEST_DATABASE_URL;
  if (!url) throw new Error("TEST_DATABASE_URL is required for PostgreSQL tests");
  if (url === process.env.DATABASE_URL) throw new Error("TEST_DATABASE_URL must differ from DATABASE_URL");
  const env = { ...process.env, DATABASE_URL: url, APP_MODE: "sandbox" };
  execFileSync("npx", ["tsx", "scripts/migrate.ts", "--reset"], { env, stdio: "inherit" });
  execFileSync("npx", ["tsx", "scripts/seed.ts"], { env, stdio: "inherit" });
}
