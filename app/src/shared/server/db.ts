import pg from "pg";

// Return bigint/int8 as JS numbers (all money values are integer IRR well within 2^53) and keep dates as strings.
pg.types.setTypeParser(20, (v) => Number(v));
pg.types.setTypeParser(1082, (v) => v); // date -> 'YYYY-MM-DD'

export type Db = pg.Pool | pg.PoolClient;
type G = typeof globalThis & { __sarvPool?: pg.Pool };

export function pool(): pg.Pool {
  const g = globalThis as G;
  if (!g.__sarvPool) {
    const url = process.env.DATABASE_URL;
    if (!url) throw new Error("DATABASE_URL is not set");
    g.__sarvPool = new pg.Pool({ connectionString: url, max: Number(process.env.PG_POOL_MAX ?? 10) });
    g.__sarvPool.on("error", (e) => console.error("[db] idle client error", e.message));
  }
  return g.__sarvPool;
}

export async function q<T extends pg.QueryResultRow = Record<string, unknown>>(
  db: Db,
  text: string,
  params: unknown[] = [],
): Promise<T[]> {
  const r = await db.query<T>(text, params as unknown[]);
  return r.rows;
}

export async function one<T extends pg.QueryResultRow = Record<string, unknown>>(
  db: Db,
  text: string,
  params: unknown[] = [],
): Promise<T | undefined> {
  const r = await db.query<T>(text, params as unknown[]);
  return r.rows[0];
}

/** Run fn inside a transaction. Retries serialization failures a bounded number of times. */
export async function tx<T>(
  fn: (c: pg.PoolClient) => Promise<T>,
  opts: { isolation?: "read committed" | "repeatable read" | "serializable"; retries?: number } = {},
): Promise<T> {
  const retries = opts.retries ?? 2;
  for (let attempt = 0; ; attempt++) {
    const c = await pool().connect();
    try {
      await c.query(`BEGIN ISOLATION LEVEL ${(opts.isolation ?? "read committed").toUpperCase()}`);
      const out = await fn(c);
      await c.query("COMMIT");
      return out;
    } catch (e) {
      await c.query("ROLLBACK").catch(() => {});
      const code = (e as { code?: string }).code;
      if ((code === "40001" || code === "40P01") && attempt < retries) continue;
      throw e;
    } finally {
      c.release();
    }
  }
}
