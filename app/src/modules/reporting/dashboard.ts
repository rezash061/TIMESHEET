import { one, pool, q } from "@/shared/server/db";
import type { Scope } from "@/shared/server/authorize";
import { addDays, localToUtc, todayIn, weekStartOf } from "@/shared/time/zone";
import { needsReminder } from "@/modules/availability/service";
import { normalize } from "@/modules/scheduling/domain/normalize";
import { loadWeekInput } from "@/modules/scheduling/infra/repository";
import { tx } from "@/shared/server/db";

export async function managerToday(scope: Scope) {
  const today = todayIn(scope.zone);
  const t0 = localToUtc(today, 0, scope.zone),
    t1 = localToUtc(addDays(today, 1), 0, scope.zone);
  const shifts = await q<{
    slot: string;
    person: string;
    name: string;
    skill: string;
    start: Date;
    end: Date;
    label: string;
    present: boolean;
    clockedAt: Date | null;
    schedule: string;
  }>(
    pool(),
    `SELECT b.slot,b.person,a.display_name AS name,sk.name AS skill,lower(b.span) AS start,upper(b.span) AS "end",sh.label,sh.schedule,
            EXISTS(SELECT 1 FROM attendance x WHERE x.org=b.org AND x.branch=b.branch AND x.person=b.person AND x.ended IS NULL) AS present,
            (SELECT min(x.started) FROM attendance x WHERE x.org=b.org AND x.branch=b.branch AND x.slot=b.slot) AS "clockedAt"
       FROM bookings b JOIN members m ON m.org=b.org AND m.branch=b.branch AND m.id=b.person JOIN accounts a ON a.id=m.account
       JOIN slots sl ON sl.org=b.org AND sl.branch=b.branch AND sl.id=b.slot JOIN skills sk ON sk.org=sl.org AND sk.branch=sl.branch AND sk.id=sl.skill
       JOIN shifts sh ON sh.org=sl.org AND sh.branch=sl.branch AND sh.id=sl.shift
      WHERE b.org=$1 AND b.branch=$2 AND b.span && tstzrange($3,$4) ORDER BY lower(b.span), a.display_name`,
    [scope.org, scope.branch, t0, t1],
  );
  const gapsToday = await q<{
    slot: string;
    skill: string;
    start: Date;
    end: Date;
    label: string;
    schedule: string;
  }>(
    pool(),
    `SELECT sl.id AS slot, sk.name AS skill, lower(sh.span) AS start, upper(sh.span) AS "end", sh.label, sh.schedule
       FROM slots sl JOIN shifts sh ON sh.org=sl.org AND sh.branch=sl.branch AND sh.id=sl.shift JOIN schedules sc ON sc.org=sh.org AND sc.branch=sh.branch AND sc.id=sh.schedule
       JOIN skills sk ON sk.org=sl.org AND sk.branch=sl.branch AND sk.id=sl.skill
      WHERE sl.org=$1 AND sl.branch=$2 AND sc.state='published' AND sl.person IS NULL AND upper(sh.span)>now() ORDER BY lower(sh.span) LIMIT 20`,
    [scope.org, scope.branch],
  );
  const counts = (await one<Record<string, number>>(
    pool(),
    `SELECT
       (SELECT count(*)::int FROM leaves WHERE org=$1 AND branch=$2 AND state='pending') AS "pendingLeaves",
       (SELECT count(*)::int FROM corrections WHERE org=$1 AND branch=$2 AND state='pending') AS "pendingCorrections",
       (SELECT count(*)::int FROM attendance WHERE org=$1 AND branch=$2 AND 'missing_out'=ANY(flags) AND ended IS NULL) AS "missingOut",
       (SELECT count(*)::int FROM payments WHERE org=$1 AND branch=$2 AND state IN ('pending','unknown') AND created_at<now()-interval '2 minutes') AS "unclearPayments",
       (SELECT count(*)::int FROM orders WHERE org=$1 AND branch=$2 AND attention IS NOT NULL AND state NOT IN ('served','cancelled')) AS "attention",
       (SELECT count(*)::int FROM orders WHERE org=$1 AND branch=$2 AND state='new') AS "newOrders",
       (SELECT count(*)::int FROM orders WHERE org=$1 AND branch=$2 AND state IN ('new','accepted','preparing','ready')) AS "openOrders",
       (SELECT count(*)::int FROM refunds WHERE org=$1 AND branch=$2 AND state IN ('requested','processing','failed')) AS "openRefunds",
       (SELECT coalesce(sum(amount),0)::bigint FROM payments WHERE org=$1 AND branch=$2 AND state='paid' AND verified_at>=$3 AND verified_at<$4) AS "salesToday",
       (SELECT coalesce(sum(amount),0)::bigint FROM refunds WHERE org=$1 AND branch=$2 AND state='confirmed' AND confirmed_at>=$3 AND confirmed_at<$4) AS "refundsToday",
       (SELECT count(*)::int FROM members WHERE org=$1 AND branch=$2 AND active) AS "team",
       (SELECT count(*)::int FROM menus WHERE org=$1 AND branch=$2 AND state='published') AS "menus"`,
    [scope.org, scope.branch, t0, t1],
  ))!;
  const week = weekStartOf(today, scope.policy.weekStart);
  const cov = await one<{ total: number; filled: number; state: string; id: string; version: number }>(
    pool(),
    `SELECT sc.id,sc.state,sc.version,count(sl.id)::int AS total,count(sl.person)::int AS filled
       FROM schedules sc JOIN weeks w ON w.org=sc.org AND w.branch=sc.branch AND w.id=sc.week
       LEFT JOIN shifts sh ON sh.org=sc.org AND sh.branch=sc.branch AND sh.schedule=sc.id LEFT JOIN slots sl ON sl.org=sh.org AND sl.branch=sh.branch AND sl.shift=sh.id
      WHERE sc.org=$1 AND sc.branch=$2 AND w.first_day=$3 AND sc.state IN ('published','draft')
      GROUP BY sc.org,sc.id ORDER BY (sc.state='published') DESC, sc.version DESC LIMIT 1`,
    [scope.org, scope.branch, week],
  );
  const recentOrders = await q(
    pool(),
    `SELECT o.id,o.number,o.table_label AS "table",o.total,o.state,o.created_at AS "createdAt",
            (SELECT string_agg(l.snapshot->>'itemName','، ') FROM order_lines l WHERE l.org=o.org AND l.branch=o.branch AND l.purchase=o.id) AS summary,
            (SELECT p.state FROM payments p WHERE p.org=o.org AND p.branch=o.branch AND p.purchase=o.id ORDER BY (p.state='paid') DESC,p.created_at DESC LIMIT 1) AS payment
       FROM orders o WHERE o.org=$1 AND o.branch=$2 AND o.state<>'awaiting_payment' ORDER BY o.created_at DESC LIMIT 6`,
    [scope.org, scope.branch],
  );
  return {
    today,
    week,
    shifts,
    gapsToday,
    counts,
    coverage: cov ?? null,
    recentOrders,
    fetchedAt: new Date().toISOString(),
  };
}

export async function weekReadiness(scope: Scope, firstDay: string) {
  const versions = await q(
    pool(),
    `SELECT sc.id,sc.state,sc.version,sc.status,sc.score,sc.created_at AS "createdAt",sc.published_at AS "publishedAt",sc.input_rev AS "inputRev",
            (SELECT count(*)::int FROM slots sl JOIN shifts sh ON sh.org=sl.org AND sh.branch=sl.branch AND sh.id=sl.shift WHERE sh.org=sc.org AND sh.branch=sc.branch AND sh.schedule=sc.id) AS slots,
            (SELECT count(sl.person)::int FROM slots sl JOIN shifts sh ON sh.org=sl.org AND sh.branch=sl.branch AND sh.id=sl.shift WHERE sh.org=sc.org AND sh.branch=sc.branch AND sh.schedule=sc.id) AS filled
       FROM schedules sc JOIN weeks w ON w.org=sc.org AND w.branch=sc.branch AND w.id=sc.week
      WHERE sc.org=$1 AND sc.branch=$2 AND w.first_day=$3 ORDER BY sc.version DESC`,
    [scope.org, scope.branch, firstDay],
  );
  const jobs = await q(
    pool(),
    `SELECT id,state,created_at AS "createdAt",result,error FROM jobs WHERE org=$1 AND branch=$2 AND kind='generate' AND payload->>'week'=$3 ORDER BY created_at DESC LIMIT 5`,
    [scope.org, scope.branch, firstDay],
  );
  let needed = 0,
    error: string | null = null,
    warnings: unknown[] = [];
  try {
    await tx(async (c) => {
      const { input } = await loadWeekInput(c, scope, firstDay);
      const n = normalize(input);
      needed = n.slots.length;
      warnings = n.warnings;
    });
  } catch (e) {
    error = (e as Error).message;
  }
  const br = await one<{ input_rev: number }>(
    pool(),
    `SELECT input_rev FROM branches WHERE org=$1 AND id=$2`,
    [scope.org, scope.branch],
  );
  return {
    week: firstDay,
    needed,
    error,
    warnings,
    missing: await needsReminder(scope),
    versions,
    jobs,
    inputRev: br!.input_rev,
  };
}

export async function staffToday(scope: Scope) {
  const shifts = await q(
    pool(),
    `SELECT b.slot,lower(b.span) AS start,upper(b.span) AS "end",sh.label,sk.name AS skill,sh.local_day::text AS day
       FROM bookings b JOIN slots sl ON sl.org=b.org AND sl.branch=b.branch AND sl.id=b.slot
       JOIN shifts sh ON sh.org=sl.org AND sh.branch=sl.branch AND sh.id=sl.shift JOIN skills sk ON sk.org=sl.org AND sk.branch=sl.branch AND sk.id=sl.skill
      WHERE b.org=$1 AND b.branch=$2 AND b.person=$3 AND upper(b.span)>now() ORDER BY lower(b.span) LIMIT 3`,
    [scope.org, scope.branch, scope.member],
  );
  const offers = await q(
    pool(),
    `SELECT o.id,o.expires,lower(sh.span) AS start,upper(sh.span) AS "end",sk.name AS skill FROM offers o JOIN slots sl ON sl.org=o.org AND sl.branch=o.branch AND sl.id=o.slot
       JOIN shifts sh ON sh.org=sl.org AND sh.branch=sl.branch AND sh.id=sl.shift JOIN skills sk ON sk.org=sl.org AND sk.branch=sl.branch AND sk.id=sl.skill
      WHERE o.org=$1 AND o.branch=$2 AND o.person=$3 AND o.state='pending' AND o.expires>now() ORDER BY o.expires`,
    [scope.org, scope.branch, scope.member],
  );
  return { shifts, offers };
}

/** Employee calendar: only their own published shifts (+ pending leave markers). */
export async function myShifts(scope: Scope, from: string, until: string) {
  const t0 = localToUtc(from, 0, scope.zone),
    t1 = localToUtc(until, 0, scope.zone);
  const shifts = await q(
    pool(),
    `SELECT b.slot AS id,lower(b.span) AS start,upper(b.span) AS "end",sh.label,sk.name AS skill,sh.local_day::text AS day,sh.break_min AS "breakMin",
            (lower(b.span)<=now()) AS started, sc.published_at AS "publishedAt",
            (SELECT l.state FROM leaves l WHERE l.org=b.org AND l.branch=b.branch AND l.person=b.person AND l.span && b.span AND l.state='pending' LIMIT 1) AS "leaveState"
       FROM bookings b JOIN slots sl ON sl.org=b.org AND sl.branch=b.branch AND sl.id=b.slot
       JOIN shifts sh ON sh.org=sl.org AND sh.branch=sl.branch AND sh.id=sl.shift JOIN skills sk ON sk.org=sl.org AND sk.branch=sl.branch AND sk.id=sl.skill
       JOIN schedules sc ON sc.org=sh.org AND sc.branch=sh.branch AND sc.id=sh.schedule
      WHERE b.org=$1 AND b.branch=$2 AND b.person=$3 AND b.span && tstzrange($4,$5) ORDER BY lower(b.span)`,
    [scope.org, scope.branch, scope.member, t0, t1],
  );
  const published = await one<{ n: number }>(
    pool(),
    `SELECT count(*)::int AS n FROM schedules sc JOIN weeks w ON w.org=sc.org AND w.branch=sc.branch AND w.id=sc.week WHERE sc.org=$1 AND sc.branch=$2 AND sc.state='published' AND w.first_day>=$3::date-6 AND w.first_day<$4`,
    [scope.org, scope.branch, from, until],
  );
  return { shifts, hasPublished: published!.n > 0 };
}

export async function myShift(scope: Scope, slot: string) {
  return one(
    pool(),
    `SELECT sl.id,lower(sh.span) AS start,upper(sh.span) AS "end",sh.label,sk.name AS skill,sh.local_day::text AS day,sh.break_min AS "breakMin",(lower(sh.span)<=now()) AS started,
            b.id IS NOT NULL AS mine
       FROM slots sl JOIN shifts sh ON sh.org=sl.org AND sh.branch=sl.branch AND sh.id=sl.shift JOIN skills sk ON sk.org=sl.org AND sk.branch=sl.branch AND sk.id=sl.skill
       LEFT JOIN bookings b ON b.org=sl.org AND b.branch=sl.branch AND b.slot=sl.id AND b.person=$4
      WHERE sl.org=$1 AND sl.branch=$2 AND sl.id=$3 AND (b.id IS NOT NULL OR EXISTS(SELECT 1 FROM offers o WHERE o.org=sl.org AND o.branch=sl.branch AND o.slot=sl.id AND o.person=$4))`,
    [scope.org, scope.branch, slot, scope.member],
  );
}

export async function myOffers(scope: Scope) {
  return q(
    pool(),
    `SELECT o.id,o.state,o.expires,o.slot,lower(sh.span) AS start,upper(sh.span) AS "end",sk.name AS skill,sh.label,sh.break_min AS "breakMin",
            (SELECT coalesce(sum((extract(epoch from upper(b.span)-lower(b.span))/60)::int),0) FROM bookings b WHERE b.org=o.org AND b.branch=o.branch AND b.person=o.person
               AND b.span && tstzrange(lower(sh.span)-interval '3 days', lower(sh.span)+interval '4 days')) AS "weekMin"
       FROM offers o JOIN slots sl ON sl.org=o.org AND sl.branch=o.branch AND sl.id=o.slot
       JOIN shifts sh ON sh.org=sl.org AND sh.branch=sl.branch AND sh.id=sl.shift JOIN skills sk ON sk.org=sl.org AND sk.branch=sl.branch AND sk.id=sl.skill
      WHERE o.org=$1 AND o.branch=$2 AND o.person=$3 ORDER BY (o.state='pending') DESC, o.created_at DESC LIMIT 50`,
    [scope.org, scope.branch, scope.member],
  );
}

/** Week board data for the Shift Builder. */
export async function scheduleBoard(scope: Scope, scheduleId: string) {
  const sc = await one<Record<string, unknown> & { week: string; base: string | null; input_rev: number }>(
    pool(),
    `SELECT sc.id,sc.state,sc.version,sc.rev,sc.status,sc.score,sc.input_rev,sc.base,sc.week,w.first_day::text AS "firstDay",sc.created_at AS "createdAt",sc.published_at AS "publishedAt",
            sc.snapshot->'stages' AS stages, sc.snapshot->>'engine' AS engine, (sc.snapshot->>'ms')::int AS ms, sc.snapshot->'warnings' AS warnings
       FROM schedules sc JOIN weeks w ON w.org=sc.org AND w.branch=sc.branch AND w.id=sc.week WHERE sc.org=$1 AND sc.branch=$2 AND sc.id=$3`,
    [scope.org, scope.branch, scheduleId],
  );
  if (!sc) return undefined;
  const slots = await q(
    pool(),
    `SELECT sl.id,sl.person,sl.locked,sl.ordinal,sl.skill,sk.name AS "skillName",sl.diagnosis,sh.id AS shift,sh.label,sh.local_day::text AS day,lower(sh.span) AS start,upper(sh.span) AS "end",
            sh.break_min AS "breakMin",sh.extra,sh.hard,sh.origin,a.display_name AS name
       FROM slots sl JOIN shifts sh ON sh.org=sl.org AND sh.branch=sl.branch AND sh.id=sl.shift JOIN skills sk ON sk.org=sl.org AND sk.branch=sl.branch AND sk.id=sl.skill
       LEFT JOIN members m ON m.org=sl.org AND m.branch=sl.branch AND m.id=sl.person LEFT JOIN accounts a ON a.id=m.account
      WHERE sh.org=$1 AND sh.branch=$2 AND sh.schedule=$3 ORDER BY sh.local_day, lower(sh.span), sk.name, sl.ordinal`,
    [scope.org, scope.branch, scheduleId],
  );
  const team = await q(
    pool(),
    `SELECT m.id,a.display_name AS name,m.max_min AS "maxMin",m.target_min AS "targetMin",
            coalesce(array_agg(sk.name ORDER BY sk.name) FILTER (WHERE sk.id IS NOT NULL),'{}') AS skills
       FROM members m JOIN accounts a ON a.id=m.account LEFT JOIN qualifications qf ON qf.org=m.org AND qf.branch=m.branch AND qf.person=m.id
       LEFT JOIN skills sk ON sk.org=qf.org AND sk.branch=qf.branch AND sk.id=qf.skill
      WHERE m.org=$1 AND m.branch=$2 AND m.active GROUP BY m.org,m.id,a.display_name ORDER BY a.display_name`,
    [scope.org, scope.branch],
  );
  const current = await one<{ id: string }>(
    pool(),
    `SELECT id FROM schedules WHERE org=$1 AND branch=$2 AND week=$3 AND state='published'`,
    [scope.org, scope.branch, sc.week],
  );
  let compare: { key: string; person: string | null }[] = [];
  const cmpId = sc.state === "published" ? sc.base : (current?.id ?? sc.base);
  if (cmpId && cmpId !== sc.id)
    compare = await q(
      pool(),
      `SELECT sh.origin||'|'||sl.skill||'|'||sl.ordinal AS key, sl.person FROM slots sl JOIN shifts sh ON sh.org=sl.org AND sh.branch=sl.branch AND sh.id=sl.shift WHERE sh.org=$1 AND sh.branch=$2 AND sh.schedule=$3`,
      [scope.org, scope.branch, cmpId],
    );
  const br = await one<{ input_rev: number }>(
    pool(),
    `SELECT input_rev FROM branches WHERE org=$1 AND id=$2`,
    [scope.org, scope.branch],
  );
  return {
    schedule: { ...sc, stale: sc.input_rev !== br!.input_rev },
    slots,
    team,
    compareWith: cmpId,
    compare,
    currentPublished: current?.id ?? null,
  };
}
