import type { Db } from "@/shared/server/db";
import { one, q } from "@/shared/server/db";
import { addDays, localToUtc } from "@/shared/time/zone";
import type { BranchPolicy } from "@/shared/server/authorize";
import type { ChangeIn, NormalizeInput, PeriodIn, TemplateIn } from "../domain/normalize";
import { slotKey } from "../domain/normalize";

export type BranchCtx = { org: string; branch: string; zone: string; policy: BranchPolicy };

export async function ensureWeek(db: Db, s: BranchCtx, firstDay: string) {
  await q(db, `INSERT INTO weeks(org,branch,first_day) VALUES($1,$2,$3) ON CONFLICT DO NOTHING`, [
    s.org,
    s.branch,
    firstDay,
  ]);
  return (await one<{ id: string; rev: number }>(
    db,
    `SELECT id,rev FROM weeks WHERE org=$1 AND branch=$2 AND first_day=$3`,
    [s.org, s.branch, firstDay],
  ))!;
}

export async function loadTemplates(
  db: Db,
  s: BranchCtx,
  from: string,
  until: string,
): Promise<TemplateIn[]> {
  const rows = await q<{
    id: string;
    weekday: number;
    vf: string;
    vu: string | null;
    label: string;
    starts: number;
    ends: number;
    next_day: boolean;
    break_min: number;
    rev: number;
    needs: { skill: string; qty: number }[] | null;
  }>(
    db,
    `SELECT t.id,t.weekday,lower(t.valid)::text AS vf,upper(t.valid)::text AS vu,t.label,
            (extract(epoch from t.starts)/60)::int AS starts,(extract(epoch from t.ends)/60)::int AS ends,
            t.next_day,t.break_min,t.rev,
            (SELECT json_agg(json_build_object('skill',n.skill,'qty',n.qty) ORDER BY n.skill) FROM needs n
              WHERE n.org=t.org AND n.branch=t.branch AND n.template=t.id) AS needs
       FROM templates t WHERE t.org=$1 AND t.branch=$2 AND NOT t.archived AND t.valid && daterange($3::date,$4::date)
      ORDER BY t.weekday,t.starts,t.id`,
    [s.org, s.branch, from, until],
  );
  return rows.map((r) => ({
    id: r.id,
    weekday: r.weekday,
    validFrom: r.vf,
    validUntil: r.vu,
    label: r.label,
    starts: r.starts,
    ends: r.ends,
    nextDay: r.next_day,
    breakMin: r.break_min,
    rev: r.rev,
    needs: r.needs ?? [],
  }));
}

export async function loadChanges(db: Db, s: BranchCtx, from: string, until: string): Promise<ChangeIn[]> {
  return q<ChangeIn>(
    db,
    `SELECT id,day::text AS day,kind,detail FROM calendar_changes WHERE org=$1 AND branch=$2 AND day>=$3 AND day<$4 ORDER BY day,created_at,id`,
    [s.org, s.branch, from, until],
  );
}

export async function loadPeriods(
  db: Db,
  s: BranchCtx,
  from: string,
  until: string,
  person?: string,
): Promise<(PeriodIn & { id: string })[]> {
  const rows = await q<{
    id: string;
    person: string;
    vf: string;
    vu: string;
    default_open: boolean;
    confirmed: boolean;
    rules: PeriodIn["rules"] | null;
  }>(
    db,
    `SELECT a.id,a.person,lower(a.valid)::text AS vf,upper(a.valid)::text AS vu,a.default_open,a.confirmed,
            (SELECT json_agg(json_build_object('weekday',r.weekday,'day',r.day::text,'start',r.start_min,'end',r.end_min,
                     'kind',r.kind,'template',r.template,'templateRev',r.template_rev) ORDER BY r.created_at,r.id)
               FROM rules r WHERE r.org=a.org AND r.branch=a.branch AND r.period=a.id) AS rules
       FROM availability a WHERE a.org=$1 AND a.branch=$2 AND a.valid && daterange($3::date,$4::date)
        AND ($5::uuid IS NULL OR a.person=$5) ORDER BY a.person, lower(a.valid)`,
    [s.org, s.branch, from, until, person ?? null],
  );
  return rows.map((r) => ({
    id: r.id,
    person: r.person,
    from: r.vf,
    until: r.vu,
    defaultOpen: r.default_open,
    confirmed: r.confirmed,
    rules: r.rules ?? [],
  }));
}

/**
 * Read a consistent solver input snapshot for one week. Call inside a REPEATABLE READ transaction.
 * busy = raw spans of fixed bookings outside this week's problem (adjacent weeks), used = net minutes of those
 * starting inside the week (none in normal operation).
 */
export async function loadWeekInput(
  db: Db,
  s: BranchCtx,
  firstDay: string,
  opts: { baseSchedule?: string | null; lockedSlots?: string[] } = {},
) {
  const br = (await one<{ input_rev: number }>(db, `SELECT input_rev FROM branches WHERE org=$1 AND id=$2`, [
    s.org,
    s.branch,
  ]))!;
  const week = await ensureWeek(db, s, firstDay);
  const until = addDays(firstDay, 7);
  const anchor = localToUtc(firstDay, 0, s.zone);
  const horizon0 = new Date(anchor.getTime() - 2 * 86400e3);
  const horizon1 = new Date(anchor.getTime() + 9 * 86400e3);
  // sequential: one transaction client cannot run concurrent queries
  const templates = await loadTemplates(db, s, firstDay, until);
  const changes = await loadChanges(db, s, firstDay, until);
  const periods = await loadPeriods(db, s, addDays(firstDay, -1), addDays(firstDay, 9));
  const members = await q<{ id: string; skills: string[]; max: number; target: number; rest: number }>(
    db,
    `SELECT m.id,m.max_min AS max,m.target_min AS target,m.rest_min AS rest,
            coalesce(array_agg(qf.skill::text ORDER BY qf.skill) FILTER (WHERE qf.skill IS NOT NULL),'{}') AS skills
       FROM members m LEFT JOIN qualifications qf ON qf.org=m.org AND qf.branch=m.branch AND qf.person=m.id
      WHERE m.org=$1 AND m.branch=$2 AND m.active GROUP BY m.org,m.id ORDER BY m.id`,
    [s.org, s.branch],
  );
  const leaves = await q<{ person: string; start: Date; end: Date }>(
    db,
    `SELECT person,lower(span) AS start,upper(span) AS "end" FROM leaves
      WHERE org=$1 AND branch=$2 AND state='approved' AND span && tstzrange($3,$4)`,
    [s.org, s.branch, horizon0, horizon1],
  );
  const external = await q<{ person: string; start: Date; end: Date; netMin: number }>(
    db,
    `SELECT b.person,lower(b.span) AS start,upper(b.span) AS "end",
            (extract(epoch from upper(b.span)-lower(b.span))/60)::int - sh.break_min AS "netMin"
       FROM bookings b JOIN slots sl ON sl.org=b.org AND sl.branch=b.branch AND sl.id=b.slot
       JOIN shifts sh ON sh.org=sl.org AND sh.branch=sl.branch AND sh.id=sl.shift
       JOIN schedules sc ON sc.org=sh.org AND sc.branch=sh.branch AND sc.id=sh.schedule
      WHERE b.org=$1 AND b.branch=$2 AND sc.week<>$3 AND b.blocking && tstzrange($4,$5)`,
    [s.org, s.branch, week.id, horizon0, horizon1],
  );
  const history = await q<{ person: string; hard: number; lastAt: Date | null }>(
    db,
    `SELECT b.person,count(*)::int AS hard,max(lower(sh.span)) AS "lastAt"
       FROM bookings b JOIN slots sl ON sl.org=b.org AND sl.branch=b.branch AND sl.id=b.slot
       JOIN shifts sh ON sh.org=sl.org AND sh.branch=sl.branch AND sh.id=sl.shift
      WHERE b.org=$1 AND b.branch=$2 AND sh.hard AND lower(sh.span)>=$3 AND lower(sh.span)<$4
      GROUP BY b.person`,
    [s.org, s.branch, new Date(anchor.getTime() - 28 * 86400e3), anchor],
  );
  let base: NormalizeInput["base"];
  let locks: NormalizeInput["locks"];
  if (opts.baseSchedule) {
    const rows = await q<{
      id: string;
      origin: string;
      skill: string;
      ordinal: number;
      person: string | null;
    }>(
      db,
      `SELECT sl.id,sh.origin,sl.skill,sl.ordinal,sl.person FROM slots sl JOIN shifts sh ON sh.org=sl.org AND sh.branch=sl.branch AND sh.id=sl.shift
        WHERE sh.org=$1 AND sh.branch=$2 AND sh.schedule=$3`,
      [s.org, s.branch, opts.baseSchedule],
    );
    base = rows.map((r) => ({ key: slotKey(r.origin, r.skill, r.ordinal), person: r.person }));
    const byId = new Map(rows.map((r) => [r.id, r]));
    locks = (opts.lockedSlots ?? []).map((id) => {
      const r = byId.get(id);
      if (!r || !r.person)
        throw Object.assign(new Error("lockedSlots must be filled slots of the base schedule"), {
          code: "LOCK_CONFLICT",
        });
      return { key: slotKey(r.origin, r.skill, r.ordinal), person: r.person };
    });
  } else if (opts.lockedSlots?.length) {
    throw Object.assign(new Error("lockedSlots require a base schedule"), { code: "LOCK_CONFLICT" });
  }
  const input: NormalizeInput = {
    zone: s.zone,
    firstDay,
    hardNight: s.policy.hardNight,
    templates,
    changes,
    members,
    periods,
    leaves,
    external,
    history,
    base,
    locks,
  };
  return { input, inputRev: br.input_rev, week };
}

export async function bumpInputRev(db: Db, s: { org: string; branch: string }) {
  await q(db, `UPDATE branches SET input_rev=input_rev+1 WHERE org=$1 AND id=$2`, [s.org, s.branch]);
}

/** Current plan of a schedule as solver keys. */
export async function schedulePlan(db: Db, s: { org: string; branch: string }, schedule: string) {
  return q<{
    id: string;
    key: string;
    person: string | null;
    locked: boolean;
    shift: string;
    skill: string;
    ordinal: number;
    origin: string;
    start: Date;
    end: Date;
    break_min: number;
    label: string;
    local_day: string;
    extra: boolean;
  }>(
    db,
    `SELECT sl.id, sh.origin||'|'||sl.skill||'|'||sl.ordinal AS key, sl.person, sl.locked, sl.shift, sl.skill, sl.ordinal, sh.origin,
            lower(sh.span) AS start, upper(sh.span) AS "end", sh.break_min, sh.label, sh.local_day::text AS local_day, sh.extra
       FROM slots sl JOIN shifts sh ON sh.org=sl.org AND sh.branch=sl.branch AND sh.id=sl.shift
      WHERE sh.org=$1 AND sh.branch=$2 AND sh.schedule=$3 ORDER BY lower(sh.span), sh.origin, sl.skill, sl.ordinal`,
    [s.org, s.branch, schedule],
  );
}
