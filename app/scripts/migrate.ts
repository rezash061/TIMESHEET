import fs from "node:fs";
import path from "node:path";
import pg from "pg";
import { loadEnv } from "./env";

loadEnv();

export async function migrate(url: string, opts: { reset?: boolean; log?: boolean } = {}) {
  const c = new pg.Client({ connectionString: url });
  await c.connect();
  try {
    if (opts.reset) {
      if (process.env.APP_MODE === "production") throw new Error("refusing to reset a production database");
      await c.query("DROP SCHEMA IF EXISTS public CASCADE; CREATE SCHEMA public;");
    }
    const ext = await c.query(
      `SELECT name FROM pg_available_extensions WHERE name IN ('btree_gist','pgcrypto')`,
    );
    if (ext.rowCount !== 2)
      throw new Error("PostgreSQL extensions btree_gist and pgcrypto must be available");
    await c.query(
      `CREATE TABLE IF NOT EXISTS schema_migrations(name text PRIMARY KEY, applied_at timestamptz NOT NULL DEFAULT now())`,
    );
    const dir = path.join(process.cwd(), "db", "migrations");
    const files = fs
      .readdirSync(dir)
      .filter((f) => f.endsWith(".sql"))
      .sort();
    const done = new Set((await c.query(`SELECT name FROM schema_migrations`)).rows.map((r) => r.name));
    for (const f of files) {
      if (done.has(f)) continue;
      const sql = fs.readFileSync(path.join(dir, f), "utf8");
      await c.query("BEGIN");
      try {
        await c.query(sql);
        await c.query(`INSERT INTO schema_migrations(name) VALUES($1)`, [f]);
        await c.query("COMMIT");
        if (opts.log !== false) console.log(`applied ${f}`);
      } catch (e) {
        await c.query("ROLLBACK");
        throw new Error(`migration ${f} failed: ${(e as Error).message}`);
      }
    }
  } finally {
    await c.end();
  }
}

if (import.meta.url === `file://${process.argv[1]}` || process.argv[1]?.endsWith("migrate.ts")) {
  const url = process.argv.includes("--test") ? process.env.TEST_DATABASE_URL! : process.env.DATABASE_URL!;
  migrate(url, { reset: process.argv.includes("--reset") }).then(
    () => console.log("migrations up to date"),
    (e) => {
      console.error(e.message);
      process.exit(1);
    },
  );
}
