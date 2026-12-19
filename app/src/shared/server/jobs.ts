import type { PoolClient } from "pg";
import { one, pool, q, tx } from "./db";

export type JobRow = {
  org: string;
  branch: string;
  id: string;
  kind: string;
  payload: Record<string, unknown>;
  state: string;
  attempts: number;
  rev: number;
  run_at: Date;
};

export class RetryLater extends Error {}

const BACKOFF = [5, 30, 120, 600];
type Handler = (job: JobRow, heartbeat: () => Promise<void>) => Promise<unknown>;
const handlers = new Map<string, Handler>();
export function registerJob(kind: string, h: Handler) {
  handlers.set(kind, h);
}

export async function enqueue(
  db: PoolClient,
  s: { org: string; branch: string },
  kind: string,
  payload: Record<string, unknown>,
  dedupe: string,
  runAt?: Date,
) {
  const r = await one<{ id: string }>(
    db,
    `INSERT INTO jobs(org,branch,kind,payload,state,dedupe,run_at) VALUES($1,$2,$3,$4,'queued',$5,coalesce($6,now()))
     ON CONFLICT(org,branch,dedupe) DO UPDATE SET dedupe=EXCLUDED.dedupe RETURNING id`,
    [s.org, s.branch, kind, JSON.stringify(payload), dedupe, runAt ?? null],
  );
  return r!.id;
}

/** Atomic claim with lease (spec §6). Expired leases are reclaimed. */
export async function claim(kinds?: string[]): Promise<JobRow | undefined> {
  return one<JobRow>(
    pool(),
    `WITH picked AS (
       SELECT org,id FROM jobs
        WHERE ((state='queued' AND run_at<=now()) OR (state='running' AND lease_until<now()))
          AND ($1::text[] IS NULL OR kind = ANY($1))
        ORDER BY run_at,id FOR UPDATE SKIP LOCKED LIMIT 1)
     UPDATE jobs j SET state='running', attempts=attempts+1, lease_until=now()+interval '60 seconds', rev=rev+1
       FROM picked p WHERE j.org=p.org AND j.id=p.id RETURNING j.*`,
    [kinds ?? null],
  );
}

async function finish(
  job: JobRow,
  state: "done" | "failed" | "queued",
  result: unknown,
  error?: string,
  delaySec = 0,
) {
  const r = await q(
    pool(),
    `UPDATE jobs SET state=$4, result=$5, error=$6, lease_until=NULL, run_at=now()+make_interval(secs=>$7), rev=rev+1
      WHERE org=$1 AND id=$2 AND rev=$3 AND state='running' RETURNING 1`,
    [
      job.org,
      job.id,
      job.rev,
      state,
      result === undefined ? null : JSON.stringify(result),
      error ?? null,
      delaySec,
    ],
  );
  return r.length === 1;
}

export async function runJob(job: JobRow) {
  const h = handlers.get(job.kind);
  if (!h) return finish(job, "failed", null, `no handler for ${job.kind}`);
  const heartbeat = async () => {
    const r = await one<{ rev: number }>(
      pool(),
      `UPDATE jobs SET lease_until=now()+interval '60 seconds', rev=rev+1 WHERE org=$1 AND id=$2 AND rev=$3 AND state='running' RETURNING rev`,
      [job.org, job.id, job.rev],
    );
    if (!r) throw new Error("lease lost");
    job.rev = r.rev;
  };
  const timer = setInterval(() => heartbeat().catch(() => {}), 20000);
  try {
    const out = await h(job, heartbeat);
    await finish(job, "done", out ?? null);
  } catch (e) {
    const msg = (e as Error).message ?? String(e);
    const permanent = (e as { permanent?: boolean }).permanent === true;
    if (!permanent && job.attempts <= BACKOFF.length)
      await finish(job, "queued", null, msg, BACKOFF[job.attempts - 1]);
    else await finish(job, "failed", (e as { result?: unknown }).result ?? null, msg);
  } finally {
    clearInterval(timer);
  }
}

export function permanentError(message: string, result?: unknown) {
  return Object.assign(new Error(message), { permanent: true, result });
}

/** Process due jobs until the time budget is spent. Used by /api/internal/tick and the worker script. */
export async function drain(maxMs: number, kinds?: string[]) {
  const until = Date.now() + maxMs;
  let n = 0;
  while (Date.now() < until) {
    const job = await claim(kinds);
    if (!job) break;
    await runJob(job);
    n++;
  }
  return n;
}

export { tx };
