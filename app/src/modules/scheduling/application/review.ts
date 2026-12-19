import { one, q, tx } from "@/shared/server/db";
import { AppError, conflict, domain, notFound } from "@/shared/server/errors";
import { audit, notify } from "@/shared/server/audit";
import type { Scope } from "@/shared/server/authorize";
import { getSchedule, liveContext } from "./context";
import { validatePlan } from "../domain/validate";
import { reasonsInPlan, duration } from "../domain/eligibility";
import { REASON_FA, type Reason } from "../domain/types";
import { scorePlan } from "../domain/objective";

/** Manual draft edit with independent validation. Drafts never touch bookings. */
export async function patchSlot(
  scope: Scope,
  scheduleId: string,
  slotId: string,
  body: { person: string | null; locked: boolean },
  ifMatch?: number,
) {
  return tx(async (c) => {
    const sc = await getSchedule(c, scope, scheduleId, true);
    if (sc.state !== "draft") throw conflict("فقط پیش‌نویس قابل ویرایش است");
    if (ifMatch !== undefined && ifMatch !== sc.rev)
      throw new AppError("STALE_REVISION", "پیش‌نویس تغییر کرده است", { rev: sc.rev });
    if (body.locked && !body.person) throw new AppError("LOCK_CONFLICT", "قفل بدون فرد مجاز نیست");
    const ctx = await liveContext(c, scope, sc);
    const slot = ctx.slots.find((x) => x.id === slotId);
    if (!slot) throw notFound("جایگاه");
    const plan = { ...ctx.plan, [slotId]: body.person };
    if (body.person) {
      const p = ctx.people.find((x) => x.id === body.person);
      if (!p) throw domain("این فرد عضو فعال شعبه نیست");
      const rs = reasonsInPlan(p, { ...slot, lock: undefined }, ctx.slots, plan);
      if (rs.length)
        throw domain("این انتخاب با قیود قطعی سازگار نیست", {
          reasons: rs.map((r) => ({ code: r, text: REASON_FA[r as Reason] })),
        });
    }
    const before = ctx.plan[slotId];
    await q(
      c,
      `UPDATE slots SET person=$4, locked=$5, rev=rev+1, diagnosis=NULL WHERE org=$1 AND branch=$2 AND id=$3`,
      [scope.org, scope.branch, slotId, body.person, body.locked],
    );
    const score = scorePlan(ctx.people, ctx.slots, plan);
    const r = await one<{ rev: number }>(
      c,
      `UPDATE schedules SET rev=rev+1, score=$4, status='manual' WHERE org=$1 AND branch=$2 AND id=$3 RETURNING rev`,
      [scope.org, scope.branch, scheduleId, JSON.stringify(score)],
    );
    await audit(c, scope, scope.member, "schedule.slot.edited", slotId, {
      schedule: scheduleId,
      before,
      after: body.person,
      locked: body.locked,
    });
    return { rev: r!.rev, slot: { id: slotId, person: body.person, locked: body.locked }, score };
  });
}

export async function publishReview(scope: Scope, scheduleId: string) {
  return tx(async (c) => {
    const sc = await getSchedule(c, scope, scheduleId);
    const ctx = await liveContext(c, scope, sc);
    const check = validatePlan(ctx.people, ctx.slots, ctx.plan);
    const cur = await one<{ id: string }>(
      c,
      `SELECT id FROM schedules WHERE org=$1 AND branch=$2 AND week=$3 AND state='published'`,
      [scope.org, scope.branch, sc.week],
    );
    const week = await one<{ rev: number }>(c, `SELECT rev FROM weeks WHERE org=$1 AND branch=$2 AND id=$3`, [
      scope.org,
      scope.branch,
      sc.week,
    ]);
    let changes: { key: string; before: string | null; after: string | null }[] = [];
    if (cur && cur.id !== sc.id) {
      const old = await q<{ key: string; person: string | null }>(
        c,
        `SELECT sh.origin||'|'||sl.skill||'|'||sl.ordinal AS key, sl.person FROM slots sl JOIN shifts sh ON sh.org=sl.org AND sh.branch=sl.branch AND sh.id=sl.shift
          WHERE sh.org=$1 AND sh.branch=$2 AND sh.schedule=$3`,
        [scope.org, scope.branch, cur.id],
      );
      const oldBy = new Map(old.map((o) => [o.key, o.person]));
      const newBy = new Map(ctx.rows.map((r) => [r.key, r.person]));
      const keys = new Set([...oldBy.keys(), ...newBy.keys()]);
      changes = [...keys]
        .filter((k) => (oldBy.get(k) ?? null) !== (newBy.get(k) ?? null))
        .map((k) => ({ key: k, before: oldBy.get(k) ?? null, after: newBy.get(k) ?? null }));
    }
    const gaps = ctx.rows
      .filter((r) => !r.person)
      .map((r) => ({
        slot: r.id,
        day: r.local_day,
        label: r.label,
        skill: r.skill,
        start: r.start,
        end: r.end,
      }));
    return {
      schedule: { id: sc.id, version: sc.version, rev: sc.rev, state: sc.state },
      current: cur?.id ?? null,
      staleInput: sc.input_rev !== ctx.inputRev,
      staleWeek: (week?.rev ?? 0) !== sc.base_rev,
      violations: check.violations,
      gaps,
      changes,
      affected: [...new Set(changes.flatMap((x) => [x.before, x.after]).filter(Boolean))],
    };
  });
}

/**
 * Atomic publication with conflict revalidation (spec §4.4). Locks branch → week → schedule in a fixed order.
 */
export async function publish(
  scope: Scope,
  scheduleId: string,
  body: { allowGaps: boolean },
  ifMatch?: number,
) {
  return tx(async (c) => {
    await one(c, `SELECT 1 FROM branches WHERE org=$1 AND id=$2 FOR UPDATE`, [scope.org, scope.branch]);
    const pre = await getSchedule(c, scope, scheduleId);
    const week = (await one<{ id: string; rev: number }>(
      c,
      `SELECT id,rev FROM weeks WHERE org=$1 AND branch=$2 AND id=$3 FOR UPDATE`,
      [scope.org, scope.branch, pre.week],
    ))!;
    const sc = await getSchedule(c, scope, scheduleId, true);
    if (sc.state !== "draft") throw conflict("این نسخه قبلاً منتشر یا بایگانی شده است");
    if (ifMatch !== undefined && ifMatch !== sc.rev)
      throw new AppError("STALE_REVISION", "پیش‌نویس تغییر کرده است", { rev: sc.rev });
    if (week.rev !== sc.base_rev)
      throw new AppError(
        "STALE_INPUT",
        "از زمان ساخت این پیش‌نویس، نسخهٔ دیگری منتشر شده است؛ دوباره بسازید یا بازبینی کنید",
      );
    const ctx = await liveContext(c, scope, sc);
    const check = validatePlan(ctx.people, ctx.slots, ctx.plan);
    if (!check.ok)
      throw new AppError(
        sc.input_rev !== ctx.inputRev ? "STALE_INPUT" : "LOCK_CONFLICT",
        "برنامه با داده‌های فعلی سازگار نیست",
        {
          violations: check.violations.map((v) => ({
            ...v,
            text: REASON_FA[v.reason as Reason] ?? v.reason,
          })),
        },
      );
    const gaps = ctx.rows.filter((r) => !r.person);
    if (gaps.length && !body.allowGaps)
      throw new AppError("GAP_CONFIRMATION_REQUIRED", "انتشار با جایگاه خالی به تأیید صریح نیاز دارد", {
        gaps: gaps.map((g) => g.id),
      });

    const cur = await one<{ id: string }>(
      c,
      `SELECT id FROM schedules WHERE org=$1 AND branch=$2 AND week=$3 AND state='published' FOR UPDATE`,
      [scope.org, scope.branch, sc.week],
    );
    const affected = new Set<string>();
    if (cur) {
      const old = await q<{
        key: string;
        person: string | null;
        started: boolean;
        worked: boolean;
        id: string;
      }>(
        c,
        `SELECT sl.id, sh.origin||'|'||sl.skill||'|'||sl.ordinal AS key, sl.person, lower(sh.span)<=now() AS started,
                EXISTS(SELECT 1 FROM attendance a WHERE a.org=sl.org AND a.branch=sl.branch AND a.slot=sl.id) AS worked
           FROM slots sl JOIN shifts sh ON sh.org=sl.org AND sh.branch=sl.branch AND sh.id=sl.shift
          WHERE sh.org=$1 AND sh.branch=$2 AND sh.schedule=$3`,
        [scope.org, scope.branch, cur.id],
      );
      const newBy = new Map(ctx.rows.map((r) => [r.key, r.person]));
      const broken = old.filter((o) => (o.started || o.worked) && (newBy.get(o.key) ?? null) !== o.person);
      if (broken.length)
        throw conflict("شیفت‌های شروع‌شده یا دارای کارکرد نباید تغییر کنند", {
          slots: broken.map((b) => b.id),
        });
      for (const o of old)
        if ((newBy.get(o.key) ?? null) !== o.person) {
          if (o.person) affected.add(o.person);
          const n = newBy.get(o.key);
          if (n) affected.add(n);
        }
      await q(
        c,
        `DELETE FROM bookings b USING slots sl, shifts sh WHERE b.org=sl.org AND b.branch=sl.branch AND b.slot=sl.id
           AND sh.org=sl.org AND sh.branch=sl.branch AND sh.id=sl.shift AND sh.schedule=$3 AND b.org=$1 AND b.branch=$2`,
        [scope.org, scope.branch, cur.id],
      );
      await q(
        c,
        `UPDATE offers o SET state='superseded', rev=o.rev+1 FROM slots sl, shifts sh
          WHERE o.org=sl.org AND o.branch=sl.branch AND o.slot=sl.id AND sh.org=sl.org AND sh.branch=sl.branch AND sh.id=sl.shift
            AND sh.schedule=$3 AND o.state='pending' AND o.org=$1 AND o.branch=$2`,
        [scope.org, scope.branch, cur.id],
      );
      await q(c, `UPDATE schedules SET state='archived', rev=rev+1 WHERE org=$1 AND branch=$2 AND id=$3`, [
        scope.org,
        scope.branch,
        cur.id,
      ]);
    } else {
      for (const r of ctx.rows) if (r.person) affected.add(r.person);
    }
    await q(
      c,
      `UPDATE schedules SET state='published', published_at=now(), rev=rev+1 WHERE org=$1 AND branch=$2 AND id=$3`,
      [scope.org, scope.branch, sc.id],
    );
    // bookings: raw span + blocking span extended by the person's mandatory rest; EXCLUDE rejects any final race
    await q(
      c,
      `INSERT INTO bookings(org,branch,span,blocking,slot,person)
       SELECT sl.org,sl.branch,sh.span,tstzrange(lower(sh.span),upper(sh.span)+make_interval(mins=>m.rest_min)),sl.id,sl.person
         FROM slots sl JOIN shifts sh ON sh.org=sl.org AND sh.branch=sl.branch AND sh.id=sl.shift
         JOIN members m ON m.org=sl.org AND m.branch=sl.branch AND m.id=sl.person
        WHERE sh.org=$1 AND sh.branch=$2 AND sh.schedule=$3 AND sl.person IS NOT NULL`,
      [scope.org, scope.branch, sc.id],
    );
    const w = await one<{ rev: number }>(
      c,
      `UPDATE weeks SET rev=rev+1 WHERE org=$1 AND branch=$2 AND id=$3 RETURNING rev`,
      [scope.org, scope.branch, sc.week],
    );
    for (const person of affected)
      await notify(
        c,
        scope,
        person,
        "schedule.published",
        { title: "برنامهٔ هفته منتشر شد", text: "شیفت‌های شما به‌روزرسانی شد" },
        "/me/shifts",
      );
    await audit(c, scope, scope.member, "schedule.published", sc.id, {
      previous: cur?.id ?? null,
      gaps: gaps.length,
      weekRev: w!.rev,
      affected: affected.size,
    });
    return { id: sc.id, state: "published", weekRev: w!.rev, gaps: gaps.length, notified: affected.size };
  });
}

/** Ranked candidates for a slot (used by the slot drawer and replacement offers). */
export async function candidates(scope: Scope, slotId: string) {
  return tx(async (c) => {
    const row = await one<{ schedule: string }>(
      c,
      `SELECT sh.schedule FROM slots sl JOIN shifts sh ON sh.org=sl.org AND sh.branch=sl.branch AND sh.id=sl.shift WHERE sl.org=$1 AND sl.branch=$2 AND sl.id=$3`,
      [scope.org, scope.branch, slotId],
    );
    if (!row) throw notFound("جایگاه");
    const sc = await getSchedule(c, scope, row.schedule);
    const ctx = await liveContext(c, scope, sc);
    const slot = ctx.slots.find((x) => x.id === slotId)!;
    const without = { ...ctx.plan, [slotId]: null };
    const loads = new Map(ctx.people.map((p) => [p.id, p.used]));
    const hardNew = new Map(ctx.people.map((p) => [p.id, 0]));
    for (const s of ctx.slots) {
      const who = without[s.id];
      if (!who) continue;
      loads.set(who, (loads.get(who) ?? 0) + duration(s));
      if (s.hard) hardNew.set(who, (hardNew.get(who) ?? 0) + 1);
    }
    const names = await q<{ id: string; name: string; skills: string[] }>(
      c,
      `SELECT m.id,a.display_name AS name, coalesce(array_agg(sk.name) FILTER (WHERE sk.name IS NOT NULL),'{}') AS skills
         FROM members m JOIN accounts a ON a.id=m.account
         LEFT JOIN qualifications qf ON qf.org=m.org AND qf.branch=m.branch AND qf.person=m.id
         LEFT JOIN skills sk ON sk.org=qf.org AND sk.branch=qf.branch AND sk.id=qf.skill
        WHERE m.org=$1 AND m.branch=$2 AND m.active GROUP BY m.org,m.id,a.display_name`,
      [scope.org, scope.branch],
    );
    const nameOf = new Map(names.map((n) => [n.id, n]));
    const list = ctx.people.map((p) => {
      const rs = reasonsInPlan(p, { ...slot, lock: undefined }, ctx.slots, without);
      const W = loads.get(p.id) ?? 0;
      const d = duration(slot);
      const h = p.history + (hardNew.get(p.id) ?? 0);
      return {
        person: p.id,
        name: nameOf.get(p.id)?.name ?? "—",
        skills: nameOf.get(p.id)?.skills ?? [],
        eligible: rs.length === 0,
        reasons: rs.map((r) => ({ code: r, text: REASON_FA[r as Reason] })),
        minutesBefore: W,
        minutesAfter: W + d,
        max: p.max,
        target: p.target,
        rank: [
          Math.abs(W + d - p.target) - Math.abs(W - p.target),
          slot.hard ? (h + 1) ** 2 - h ** 2 : 0,
          slot.cost?.[p.id] ?? 1,
          slot.hard ? p.last : 0,
        ],
        current: ctx.plan[slotId] === p.id,
      };
    });
    list.sort(
      (x, y) =>
        Number(y.eligible) - Number(x.eligible) ||
        cmp(x.rank, y.rank) ||
        x.person.localeCompare(y.person, "en"),
    );
    const r = ctx.rows.find((x) => x.id === slotId)!;
    return {
      slot: {
        id: slotId,
        schedule: sc.id,
        scheduleState: sc.state,
        skill: r.skill,
        start: r.start,
        end: r.end,
        label: r.label,
        day: r.local_day,
        person: r.person,
        locked: r.locked,
        hard: slot.hard,
      },
      candidates: list,
    };
  });
}

function cmp(a: number[], b: number[]) {
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return a[i] - b[i];
  return 0;
}
