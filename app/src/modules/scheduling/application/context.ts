import type { Db } from "@/shared/server/db";
import { one } from "@/shared/server/db";
import { AppError, notFound } from "@/shared/server/errors";
import { normalize } from "../domain/normalize";
import { loadWeekInput, schedulePlan, type BranchCtx } from "../infra/repository";
import type { Person, Plan, Slot } from "../domain/types";

export type ScheduleRow = {
  id: string;
  state: "draft" | "published" | "archived";
  version: number;
  rev: number;
  input_rev: number;
  base_rev: number;
  score: number[] | null;
  status: string;
  week: string;
  first_day: string;
  base: string | null;
  snapshot: Record<string, unknown>;
  published_at: Date | null;
};

export async function getSchedule(db: Db, s: { org: string; branch: string }, id: string, lock = false) {
  const r = await one<ScheduleRow>(
    db,
    `SELECT sc.id,sc.state,sc.version,sc.rev,sc.input_rev,sc.base_rev,sc.score,sc.status,sc.week,w.first_day::text AS first_day,sc.base,sc.snapshot,sc.published_at
       FROM schedules sc JOIN weeks w ON w.org=sc.org AND w.branch=sc.branch AND w.id=sc.week
      WHERE sc.org=$1 AND sc.branch=$2 AND sc.id=$3 ${lock ? "FOR UPDATE OF sc" : ""}`,
    [s.org, s.branch, id],
  );
  if (!r) throw notFound("برنامه");
  return r;
}

/**
 * Live validation context: people are normalized from the *current* inputs (leave, availability, skills…),
 * slots come from the stored schedule rows. Slot ids are DB slot ids.
 */
export async function liveContext(db: Db, s: BranchCtx, schedule: ScheduleRow) {
  const { input, inputRev } = await loadWeekInput(db, s, schedule.first_day);
  let n;
  try {
    n = normalize(input);
  } catch (e) {
    throw new AppError("DOMAIN_RULE", "ورودی برنامه‌ریزی متناقض است", { message: (e as Error).message });
  }
  const rows = await schedulePlan(db, s, schedule.id);
  const costByKey = new Map(n.slots.map((x) => [x.id, x.cost]));
  const anchor = n.anchor.getTime();
  const rel = (d: Date) => Math.round((new Date(d).getTime() - anchor) / 60000);
  const hardRows = await import("@/shared/server/db").then(({ q }) =>
    q<{ id: string; hard: boolean }>(
      db,
      `SELECT id,hard FROM shifts WHERE org=$1 AND branch=$2 AND schedule=$3`,
      [s.org, s.branch, schedule.id],
    ),
  );
  const hard = new Map(hardRows.map((h) => [h.id, h.hard]));
  const slots: Slot[] = rows.map((r) => ({
    id: r.id,
    skill: r.skill,
    a: rel(r.start),
    b: rel(r.end),
    pause: r.break_min,
    hard: hard.get(r.shift) ?? false,
    lock: r.locked && r.person ? r.person : undefined,
    cost: costByKey.get(r.key),
  }));
  const plan: Plan = Object.fromEntries(rows.map((r) => [r.id, r.person]));
  const people: Person[] = n.people;
  return { rows, slots, plan, people, inputRev, anchor: n.anchor, warnings: n.warnings };
}
