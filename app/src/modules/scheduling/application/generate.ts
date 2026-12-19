import type { PoolClient } from "pg";
import { one, pool, q, tx } from "@/shared/server/db";
import { AppError, domain } from "@/shared/server/errors";
import { enqueue, permanentError, registerJob, type JobRow } from "@/shared/server/jobs";
import { audit } from "@/shared/server/audit";
import { DEFAULT_POLICY, type BranchPolicy, type Scope } from "@/shared/server/authorize";
import { weekdayOf } from "@/shared/time/zone";
import { normalize, type NormalizeOutput } from "../domain/normalize";
import { solveWeek } from "../domain/solve";
import { reasonsInPlan } from "../domain/eligibility";
import { validatePlan } from "../domain/validate";
import { loadWeekInput, type BranchCtx } from "../infra/repository";
import { HighsRunner } from "../infra/highs-runner";
import type { Plan, SolveResult } from "../domain/types";

export const ALGORITHM_VERSION = "sarv-lex-1";

export async function requestGenerate(
  scope: Scope,
  body: { week: string; base?: string; lockedSlots?: string[] },
  idemKey: string,
) {
  if (weekdayOf(body.week) !== scope.policy.weekStart) throw domain("تاریخ باید روز شروع هفتهٔ شعبه باشد");
  return tx(async (c) => {
    if (body.base) {
      const b = await one<{ week_day: string }>(
        c,
        `SELECT w.first_day::text AS week_day FROM schedules s JOIN weeks w ON w.org=s.org AND w.branch=s.branch AND w.id=s.week
          WHERE s.org=$1 AND s.branch=$2 AND s.id=$3`,
        [scope.org, scope.branch, body.base],
      );
      if (!b) throw new AppError("NOT_FOUND", "نسخهٔ مبنا پیدا نشد");
      if (b.week_day !== body.week) throw domain("نسخهٔ مبنا متعلق به هفتهٔ دیگری است");
      if (body.lockedSlots?.length) {
        const ok = await q(
          c,
          `SELECT sl.id FROM slots sl JOIN shifts sh ON sh.org=sl.org AND sh.branch=sl.branch AND sh.id=sl.shift
            WHERE sl.org=$1 AND sl.branch=$2 AND sh.schedule=$3 AND sl.id = ANY($4::uuid[]) AND sl.person IS NOT NULL`,
          [scope.org, scope.branch, body.base, body.lockedSlots],
        );
        if (ok.length !== new Set(body.lockedSlots).size)
          throw new AppError("LOCK_CONFLICT", "قفل فقط روی جایگاه پرشدهٔ نسخهٔ مبنا مجاز است");
      }
    } else if (body.lockedSlots?.length) throw new AppError("LOCK_CONFLICT", "قفل بدون نسخهٔ مبنا مجاز نیست");
    const id = await enqueue(
      c,
      scope,
      "generate",
      { week: body.week, base: body.base ?? null, lockedSlots: body.lockedSlots ?? [], member: scope.member },
      `generate:${idemKey}`,
    );
    await audit(c, scope, scope.member, "schedule.generate.requested", id, { week: body.week });
    return { id, state: "queued" as const };
  });
}

let runner: HighsRunner | undefined;
function mip() {
  runner ??= new HighsRunner();
  return (lp: string, t: number) => runner!.solve(lp, t);
}

export function diagnose(n: NormalizeOutput, plan: Plan) {
  const out: Record<string, { person: string; reasons: string[] }[]> = {};
  for (const s of n.slots) {
    if (plan[s.id]) continue;
    out[s.id] = n.people.map((p) => ({ person: p.id, reasons: reasonsInPlan(p, s, n.slots, plan) }));
  }
  return out;
}

/** Persist a computed plan as a new draft version (shared by the generator and manual "copy as draft"). */
export async function saveDraft(
  c: PoolClient,
  s: BranchCtx,
  args: {
    weekId: string;
    firstDay: string;
    inputRev: number;
    weekRev: number;
    base: string | null;
    createdBy: string | null;
    n: NormalizeOutput;
    plan: Plan;
    result: Partial<SolveResult>;
    locks: Set<string>;
  },
) {
  const v = await one<{ v: number }>(
    c,
    `SELECT coalesce(max(version),0)+1 AS v FROM schedules WHERE org=$1 AND branch=$2 AND week=$3`,
    [s.org, s.branch, args.weekId],
  );
  const snapshot = {
    algorithm: ALGORITHM_VERSION,
    zone: s.zone,
    week: args.firstDay,
    inputRev: args.inputRev,
    weekRev: args.weekRev,
    engine: args.result.engine,
    stages: args.result.stages ?? [],
    nodes: args.result.nodes ?? 0,
    ms: args.result.ms ?? 0,
    warnings: args.n.warnings,
    // normalized numeric input (member ids only, no private data)
    input: { people: args.n.people, slots: args.n.slots },
  };
  const sch = (await one<{ id: string }>(
    c,
    `INSERT INTO schedules(org,branch,state,version,input_rev,base_rev,score,status,snapshot,week,base,created_by)
     VALUES($1,$2,'draft',$3,$4,$5,$6,$7,$8,$9,$10,$11) RETURNING id`,
    [
      s.org,
      s.branch,
      v!.v,
      args.inputRev,
      args.weekRev,
      JSON.stringify(args.result.score ?? null),
      args.result.status ?? "manual",
      JSON.stringify(snapshot),
      args.weekId,
      args.base,
      args.createdBy,
    ],
  ))!;
  const diag = diagnose(args.n, args.plan);
  const slotsBy = new Map(args.n.slots.map((x) => [x.id, x]));
  for (const sh of args.n.shifts) {
    const hard = args.n.slots.some((x) => args.n.slotMeta.get(x.id)!.origin === sh.origin && x.hard);
    const row = (await one<{ id: string }>(
      c,
      `INSERT INTO shifts(org,branch,origin,local_day,span,break_min,label,extra,hard,schedule,template)
       VALUES($1,$2,$3,$4,tstzrange($5,$6),$7,$8,$9,$10,$11,$12) RETURNING id`,
      [
        s.org,
        s.branch,
        sh.origin,
        sh.day,
        sh.start,
        sh.end,
        sh.breakMin,
        sh.label,
        sh.extra,
        hard,
        sch.id,
        sh.template,
      ],
    ))!;
    for (const [key, meta] of args.n.slotMeta) {
      if (meta.origin !== sh.origin) continue;
      const person = args.plan[key] ?? null;
      await q(
        c,
        `INSERT INTO slots(org,branch,ordinal,locked,diagnosis,shift,skill,person) VALUES($1,$2,$3,$4,$5,$6,$7,$8)`,
        [
          s.org,
          s.branch,
          meta.ordinal,
          args.locks.has(key) && !!person,
          diag[key] ? JSON.stringify(diag[key]) : null,
          row.id,
          meta.skill,
          person,
        ],
      );
      void slotsBy;
    }
  }
  return { scheduleId: sch.id, version: v!.v };
}

async function runGenerate(job: JobRow) {
  const p = job.payload as { week: string; base: string | null; lockedSlots: string[]; member: string };
  const br = await one<{ zone: string; policy: Partial<BranchPolicy> }>(
    pool(),
    `SELECT zone,policy FROM branches WHERE org=$1 AND id=$2`,
    [job.org, job.branch],
  );
  if (!br) throw permanentError("branch missing");
  const s: BranchCtx = {
    org: job.org,
    branch: job.branch,
    zone: br.zone,
    policy: { ...DEFAULT_POLICY, ...br.policy },
  };

  // 1. consistent snapshot in a short transaction
  const snap = await tx(
    async (c) => loadWeekInput(c, s, p.week, { baseSchedule: p.base, lockedSlots: p.lockedSlots }),
    { isolation: "repeatable read" },
  ).catch((e) => {
    if ((e as { code?: string }).code === "LOCK_CONFLICT")
      throw permanentError("LOCK_CONFLICT", { code: "LOCK_CONFLICT", message: (e as Error).message });
    throw e;
  });
  let n: NormalizeOutput;
  try {
    n = normalize(snap.input);
  } catch (e) {
    throw permanentError("INVALID_INPUT", { code: "INVALID_INPUT", message: (e as Error).message });
  }
  // 2. solve outside of any transaction
  let result: SolveResult;
  try {
    result = await solveWeek(n.people, n.slots, {
      mip: mip(),
      timeLimitSec: Number(process.env.SOLVER_TIME_LIMIT_SEC ?? 20),
    });
  } catch (e) {
    if ((e as { code?: string }).code === "LOCK_CONFLICT")
      throw permanentError("LOCK_CONFLICT", {
        code: "LOCK_CONFLICT",
        slot: (e as { slot?: string }).slot,
        message: "قفل با قیود سازگار نیست",
      });
    throw e;
  }
  if (!result.plan) {
    // no plan: never presented as proven shortage unless the search completed
    return { status: result.status, score: null, nodes: result.nodes, engine: result.engine, ms: result.ms };
  }
  const check = validatePlan(n.people, n.slots, result.plan);
  if (!check.ok)
    throw permanentError("VALIDATION_FAILED", { code: "VALIDATION_FAILED", violations: check.violations });

  // 3. save only if the input did not change while solving
  const saved = await tx(async (c) => {
    const cur = await one<{ input_rev: number }>(
      c,
      `SELECT input_rev FROM branches WHERE org=$1 AND id=$2 FOR SHARE`,
      [s.org, s.branch],
    );
    if (cur!.input_rev !== snap.inputRev) throw new Error("STALE_INPUT"); // transient: retried with a fresh snapshot
    const out = await saveDraft(c, s, {
      weekId: snap.week.id,
      firstDay: p.week,
      inputRev: snap.inputRev,
      weekRev: snap.week.rev,
      base: p.base,
      createdBy: p.member,
      n,
      plan: result.plan!,
      result,
      locks: new Set((snap.input.locks ?? []).map((l) => l.key)),
    });
    await audit(c, s, p.member, "schedule.generated", out.scheduleId, {
      status: result.status,
      score: result.score,
    });
    return out;
  });
  return {
    scheduleId: saved.scheduleId,
    version: saved.version,
    status: result.status,
    score: result.score,
    nodes: result.nodes,
    engine: result.engine,
    ms: result.ms,
  };
}

registerJob("generate", runGenerate);
