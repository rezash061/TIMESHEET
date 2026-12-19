import { z } from "zod";
import { one, pool, q, tx } from "@/shared/server/db";
import { AppError, conflict, domain, notFound } from "@/shared/server/errors";
import { audit, notify } from "@/shared/server/audit";
import type { Scope } from "@/shared/server/authorize";
import { consumeStepUp } from "@/modules/notifications/stepup";
import { addDays, localDate, localToUtc } from "@/shared/time/zone";

export const ClockBody = z.object({
  action: z.enum(["in", "breakStart", "breakEnd", "out"]),
  requestId: z.string().uuid(),
});

type Entry = {
  id: string;
  started: Date;
  ended: Date | null;
  state: string;
  slot: string | null;
  flags: string[];
  openBreak: string | null;
};

async function openEntry(c: Parameters<typeof q>[0], scope: Scope, lock = false): Promise<Entry | undefined> {
  return one<Entry>(
    c,
    `SELECT a.id,a.started,a.ended,a.state,a.slot,a.flags,
            (SELECT b.id FROM breaks b WHERE b.org=a.org AND b.branch=a.branch AND b.entry=a.id AND b.ended IS NULL) AS "openBreak"
       FROM attendance a WHERE a.org=$1 AND a.branch=$2 AND a.person=$3 AND a.ended IS NULL ${lock ? "FOR UPDATE" : ""}`,
    [scope.org, scope.branch, scope.member],
  );
}

/** State machine (spec §5): in → (breakStart → breakEnd)* → out. Server time only. */
export async function clock(scope: Scope, body: z.infer<typeof ClockBody>, proof?: string | null) {
  return tx(async (c) => {
    if (scope.policy.stepUp.clock)
      await consumeStepUp(c, scope, `clock.${body.action}`, body.requestId, proof);
    await one(c, `SELECT 1 FROM members WHERE org=$1 AND branch=$2 AND id=$3 FOR UPDATE`, [
      scope.org,
      scope.branch,
      scope.member,
    ]);
    const cur = await openEntry(c, scope, true);
    const now = (await one<{ now: Date }>(c, `SELECT now() AS now`))!.now;
    let entry: string;
    switch (body.action) {
      case "in": {
        if (cur) throw conflict("ورود قبلاً ثبت شده است", { entry: cur.id });
        const slot = await one<{ slot: string }>(
          c,
          `SELECT b.slot FROM bookings b WHERE b.org=$1 AND b.branch=$2 AND b.person=$3
              AND now() >= lower(b.span) - interval '60 minutes' AND now() < upper(b.span)
              AND NOT EXISTS (SELECT 1 FROM attendance a WHERE a.org=b.org AND a.branch=b.branch AND a.slot=b.slot)
            ORDER BY lower(b.span) LIMIT 1`,
          [scope.org, scope.branch, scope.member],
        );
        const r = await one<{ id: string }>(
          c,
          `INSERT INTO attendance(org,branch,started,state,person,slot,flags) VALUES($1,$2,now(),'open',$3,$4,$5) RETURNING id`,
          [scope.org, scope.branch, scope.member, slot?.slot ?? null, slot ? [] : ["no_shift"]],
        );
        entry = r!.id;
        break;
      }
      case "breakStart":
        if (!cur) throw conflict("ابتدا ورود را ثبت کنید");
        if (cur.openBreak) throw conflict("استراحت در جریان است");
        await q(c, `INSERT INTO breaks(org,branch,started,entry) VALUES($1,$2,now(),$3)`, [
          scope.org,
          scope.branch,
          cur.id,
        ]);
        entry = cur.id;
        break;
      case "breakEnd":
        if (!cur?.openBreak) throw conflict("استراحت بازی وجود ندارد");
        await q(c, `UPDATE breaks SET ended=now(), rev=rev+1 WHERE org=$1 AND branch=$2 AND id=$3`, [
          scope.org,
          scope.branch,
          cur.openBreak,
        ]);
        entry = cur.id;
        break;
      case "out":
        if (!cur) throw conflict("ورود باز وجود ندارد");
        if (cur.openBreak) throw conflict("ابتدا پایان استراحت را ثبت کنید");
        await q(
          c,
          `UPDATE attendance SET ended=now(), state='closed', rev=rev+1 WHERE org=$1 AND branch=$2 AND id=$3`,
          [scope.org, scope.branch, cur.id],
        );
        entry = cur.id;
        break;
    }
    await audit(c, scope, scope.member, `clock.${body.action}`, entry, { at: now });
    return { entry, action: body.action, at: now, status: await entryStatus(c, scope, entry) };
  });
}

async function entryStatus(c: Parameters<typeof q>[0], scope: Scope, id: string) {
  return one(
    c,
    `SELECT a.id,a.started,a.ended,a.state,a.flags,a.slot,
            coalesce((SELECT json_agg(json_build_object('started',b.started,'ended',b.ended) ORDER BY b.started) FROM breaks b WHERE b.org=a.org AND b.branch=a.branch AND b.entry=a.id),'[]') AS breaks
       FROM attendance a WHERE a.org=$1 AND a.branch=$2 AND a.id=$3`,
    [scope.org, scope.branch, id],
  );
}

export async function myClockState(scope: Scope) {
  const cur = await openEntry(pool(), scope);
  const status = cur ? await entryStatus(pool(), scope, cur.id) : null;
  const next = cur ? (cur.openBreak ? ["breakEnd"] : ["breakStart", "out"]) : ["in"];
  return { open: status, allowed: next, serverTime: new Date() };
}

const NET = `(extract(epoch from (a.ended-a.started)) - coalesce((SELECT sum(extract(epoch from (b.ended-b.started))) FROM breaks b
               WHERE b.org=a.org AND b.branch=a.branch AND b.entry=a.id AND b.ended IS NOT NULL),0))`;

/** Attendance ledger. Employees only ever see their own rows. */
export async function listAttendance(scope: Scope, from: string, until: string, person?: string) {
  const who = scope.role === "manager" ? (person ?? null) : scope.member;
  const t0 = localToUtc(from, 0, scope.zone),
    t1 = localToUtc(until, 0, scope.zone);
  return q(
    pool(),
    `SELECT a.id,a.person,ac.display_name AS name,a.started,a.ended,a.state,a.flags,a.approved_at AS "approvedAt",a.rev,
            CASE WHEN a.ended IS NULL THEN NULL ELSE round(${NET})::int END AS "netSec",
            lower(sh.span) AS "shiftStart", upper(sh.span) AS "shiftEnd", sh.break_min AS "shiftBreak", sh.label AS "shiftLabel",
            coalesce((SELECT json_agg(json_build_object('started',b.started,'ended',b.ended) ORDER BY b.started) FROM breaks b WHERE b.org=a.org AND b.branch=a.branch AND b.entry=a.id),'[]') AS breaks,
            (SELECT json_agg(json_build_object('id',k.id,'state',k.state,'proposed',k.proposed,'before',k.before_data,'reason',k.reason,'note',k.decision_note,'created',k.created_at) ORDER BY k.created_at DESC)
               FROM corrections k WHERE k.org=a.org AND k.branch=a.branch AND k.entry=a.id) AS corrections
       FROM attendance a JOIN members m ON m.org=a.org AND m.branch=a.branch AND m.id=a.person JOIN accounts ac ON ac.id=m.account
       LEFT JOIN slots sl ON sl.org=a.org AND sl.branch=a.branch AND sl.id=a.slot
       LEFT JOIN shifts sh ON sh.org=sl.org AND sh.branch=sl.branch AND sh.id=sl.shift
      WHERE a.org=$1 AND a.branch=$2 AND a.started>=$3 AND a.started<$4 AND ($5::uuid IS NULL OR a.person=$5)
      ORDER BY a.started DESC`,
    [scope.org, scope.branch, t0, t1, who],
  );
}

export const CorrectionBody = z.object({
  started: z.string().datetime({ offset: true }),
  ended: z.string().datetime({ offset: true }),
  reason: z.string().trim().min(3).max(300),
});

export async function requestCorrection(scope: Scope, entryId: string, body: z.infer<typeof CorrectionBody>) {
  const s = new Date(body.started),
    e = new Date(body.ended);
  if (!(e > s)) throw domain("پایان باید بعد از شروع باشد", { field: "ended" });
  if (e.getTime() - s.getTime() > 20 * 3600e3)
    throw domain("مدت حضور بیش از ۲۰ ساعت است", { field: "ended" });
  if (e.getTime() > Date.now() + 5 * 60000) throw domain("زمان آینده مجاز نیست", { field: "ended" });
  return tx(async (c) => {
    const a = await one<{ person: string; started: Date; ended: Date | null; state: string }>(
      c,
      `SELECT person,started,ended,state FROM attendance WHERE org=$1 AND branch=$2 AND id=$3 FOR UPDATE`,
      [scope.org, scope.branch, entryId],
    );
    if (!a || (a.person !== scope.member && scope.role !== "manager")) throw notFound("رکورد کارکرد");
    const overlap = await one(
      c,
      `SELECT 1 FROM attendance WHERE org=$1 AND branch=$2 AND person=$3 AND id<>$4 AND tstzrange(started,coalesce(ended,'infinity')) && tstzrange($5,$6)`,
      [scope.org, scope.branch, a.person, entryId, s, e],
    );
    if (overlap) throw domain("این بازه با رکورد دیگری تداخل دارد", { field: "started" });
    const pending = await one(
      c,
      `SELECT 1 FROM corrections WHERE org=$1 AND branch=$2 AND entry=$3 AND state='pending'`,
      [scope.org, scope.branch, entryId],
    );
    if (pending) throw conflict("درخواست اصلاح دیگری در انتظار بررسی است");
    const r = await one<{ id: string }>(
      c,
      `INSERT INTO corrections(org,branch,before_data,proposed,state,reason,entry,requested_by) VALUES($1,$2,$3,$4,'pending',$5,$6,$7) RETURNING id`,
      [
        scope.org,
        scope.branch,
        JSON.stringify({ started: a.started, ended: a.ended }),
        JSON.stringify({ started: s, ended: e }),
        body.reason,
        entryId,
        scope.member,
      ],
    );
    const managers = await q<{ id: string }>(
      c,
      `SELECT id FROM members WHERE org=$1 AND branch=$2 AND role='manager' AND active AND id<>$3`,
      [scope.org, scope.branch, scope.member],
    );
    for (const m of managers)
      await notify(
        c,
        scope,
        m.id,
        "correction.requested",
        { title: "درخواست اصلاح کارکرد" },
        `/manage/${scope.branch}/attendance`,
      );
    await audit(c, scope, scope.member, "correction.requested", r!.id, {});
    return { id: r!.id, state: "pending" };
  });
}

export async function listCorrections(scope: Scope, state?: string) {
  return q(
    pool(),
    `SELECT k.id,k.state,k.reason,k.before_data AS before,k.proposed,k.decision_note AS note,k.created_at AS created,k.decided_at AS decided,k.entry,k.rev,
            a.person,ac.display_name AS name
       FROM corrections k JOIN attendance a ON a.org=k.org AND a.branch=k.branch AND a.id=k.entry
       JOIN members m ON m.org=a.org AND m.branch=a.branch AND m.id=a.person JOIN accounts ac ON ac.id=m.account
      WHERE k.org=$1 AND k.branch=$2 AND ($3::uuid IS NULL OR a.person=$3) AND ($4::text IS NULL OR k.state=$4)
      ORDER BY k.created_at DESC`,
    [scope.org, scope.branch, scope.role === "manager" ? null : scope.member, state ?? null],
  );
}

export async function decideCorrection(
  scope: Scope,
  id: string,
  body: { approve: boolean; note?: string },
  ifMatch?: number,
) {
  return tx(async (c) => {
    const k = await one<{
      entry: string;
      state: string;
      rev: number;
      proposed: { started: string; ended: string };
      person: string;
    }>(
      c,
      `SELECT k.entry,k.state,k.rev,k.proposed,a.person FROM corrections k JOIN attendance a ON a.org=k.org AND a.branch=k.branch AND a.id=k.entry
        WHERE k.org=$1 AND k.branch=$2 AND k.id=$3 FOR UPDATE OF k, a`,
      [scope.org, scope.branch, id],
    );
    if (!k) throw notFound("درخواست اصلاح");
    if (ifMatch !== undefined && ifMatch !== k.rev)
      throw new AppError("STALE_REVISION", "درخواست تغییر کرده است", { rev: k.rev });
    if (k.state !== "pending") throw conflict("برای این درخواست قبلاً تصمیم گرفته شده است");
    if (body.approve) {
      const outside = await one(
        c,
        `SELECT 1 FROM breaks WHERE org=$1 AND branch=$2 AND entry=$3 AND (started<$4 OR coalesce(ended,started)>$5)`,
        [scope.org, scope.branch, k.entry, k.proposed.started, k.proposed.ended],
      );
      if (outside) throw domain("استراحت ثبت‌شده خارج از بازهٔ پیشنهادی است");
      await q(
        c,
        `UPDATE attendance SET started=$4, ended=$5, state='closed', approved_at=NULL, approved_by=NULL,
                flags=array_remove(flags,'missing_out'), rev=rev+1 WHERE org=$1 AND branch=$2 AND id=$3`,
        [scope.org, scope.branch, k.entry, k.proposed.started, k.proposed.ended],
      );
    }
    await q(
      c,
      `UPDATE corrections SET state=$4, reviewer=$5, decision_note=$6, decided_at=now(), rev=rev+1 WHERE org=$1 AND branch=$2 AND id=$3`,
      [scope.org, scope.branch, id, body.approve ? "approved" : "rejected", scope.member, body.note ?? null],
    );
    await notify(
      c,
      scope,
      k.person,
      "correction.decided",
      { title: body.approve ? "اصلاح کارکرد تأیید شد" : "اصلاح کارکرد رد شد" },
      `/me/attendance`,
    );
    await audit(c, scope, scope.member, body.approve ? "correction.approved" : "correction.rejected", id, {
      entry: k.entry,
      proposed: k.proposed,
    });
    return { id, state: body.approve ? "approved" : "rejected" };
  }).catch((e) => {
    if ((e as { code?: string }).code === "23P01") throw domain("بازهٔ اصلاح‌شده با رکورد دیگری تداخل دارد");
    throw e;
  });
}

export async function approveEntry(scope: Scope, id: string, ifMatch?: number) {
  return tx(async (c) => {
    const a = await one<{ rev: number; state: string; ended: Date | null }>(
      c,
      `SELECT rev,state,ended FROM attendance WHERE org=$1 AND branch=$2 AND id=$3 FOR UPDATE`,
      [scope.org, scope.branch, id],
    );
    if (!a) throw notFound("رکورد کارکرد");
    if (ifMatch !== undefined && ifMatch !== a.rev)
      throw new AppError("STALE_REVISION", "رکورد تغییر کرده است", { rev: a.rev });
    if (!a.ended) throw domain("رکورد باز قابل تأیید نیست؛ ابتدا خروج یا اصلاح ثبت شود");
    const pend = await one(
      c,
      `SELECT 1 FROM corrections WHERE org=$1 AND branch=$2 AND entry=$3 AND state='pending'`,
      [scope.org, scope.branch, id],
    );
    if (pend) throw conflict("اصلاح در انتظار بررسی است");
    const r = await one<{ rev: number }>(
      c,
      `UPDATE attendance SET state='approved', approved_at=now(), approved_by=$4, rev=rev+1 WHERE org=$1 AND branch=$2 AND id=$3 RETURNING rev`,
      [scope.org, scope.branch, id, scope.member],
    );
    await audit(c, scope, scope.member, "attendance.approved", id, {});
    return { id, state: "approved", rev: r!.rev };
  });
}

/** Flag open entries well past their shift end as missing clock-out (run by tick). */
export async function flagMissingClockOut() {
  return q(
    pool(),
    `UPDATE attendance a SET flags=array_append(a.flags,'missing_out'), rev=a.rev+1
       FROM slots sl JOIN shifts sh ON sh.org=sl.org AND sh.branch=sl.branch AND sh.id=sl.shift
      WHERE a.org=sl.org AND a.branch=sl.branch AND a.slot=sl.id AND a.ended IS NULL AND upper(sh.span) < now()-interval '2 hours'
        AND NOT ('missing_out' = ANY(a.flags)) RETURNING a.id`,
  );
}

export type TimeRow = {
  person: string;
  name: string;
  day: string;
  scheduledMin: number;
  workedMin: number;
  lateMin: number;
  deltaMin: number;
  approval: "approved" | "pending" | "open" | "none";
};

/** Per person and day: scheduled vs actual (net), lateness, delta and approval state. Open entries never count. */
export async function timeReport(
  scope: Scope,
  from: string,
  until: string,
  person?: string,
): Promise<TimeRow[]> {
  const who = scope.role === "manager" ? (person ?? null) : scope.member;
  const t0 = localToUtc(from, 0, scope.zone),
    t1 = localToUtc(until, 0, scope.zone);
  const sched = await q<{ person: string; day: string; min: number }>(
    pool(),
    `SELECT b.person, sh.local_day::text AS day, sum((extract(epoch from upper(b.span)-lower(b.span))/60)::int - sh.break_min)::int AS min
       FROM bookings b JOIN slots sl ON sl.org=b.org AND sl.branch=b.branch AND sl.id=b.slot JOIN shifts sh ON sh.org=sl.org AND sh.branch=sl.branch AND sh.id=sl.shift
      WHERE b.org=$1 AND b.branch=$2 AND sh.local_day>=$3 AND sh.local_day<$4 AND ($5::uuid IS NULL OR b.person=$5) GROUP BY 1,2`,
    [scope.org, scope.branch, from, until, who],
  );
  const work = await q<{
    person: string;
    started: Date;
    ended: Date | null;
    state: string;
    net: number | null;
    late: number | null;
  }>(
    pool(),
    `SELECT a.person,a.started,a.ended,a.state, CASE WHEN a.ended IS NULL THEN NULL ELSE ${NET} END AS net,
            CASE WHEN sh.id IS NULL THEN NULL ELSE greatest(0, extract(epoch from a.started-lower(sh.span))/60)::int END AS late
       FROM attendance a LEFT JOIN slots sl ON sl.org=a.org AND sl.branch=a.branch AND sl.id=a.slot
       LEFT JOIN shifts sh ON sh.org=sl.org AND sh.branch=sl.branch AND sh.id=sl.shift
      WHERE a.org=$1 AND a.branch=$2 AND a.started>=$3 AND a.started<$4 AND ($5::uuid IS NULL OR a.person=$5)`,
    [scope.org, scope.branch, t0, t1, who],
  );
  const names = new Map(
    (
      await q<{ id: string; name: string }>(
        pool(),
        `SELECT m.id,a.display_name AS name FROM members m JOIN accounts a ON a.id=m.account WHERE m.org=$1 AND m.branch=$2`,
        [scope.org, scope.branch],
      )
    ).map((r) => [r.id, r.name]),
  );
  const rows = new Map<string, TimeRow>();
  const get = (person: string, day: string) => {
    const k = `${person}|${day}`;
    let r = rows.get(k);
    if (!r)
      rows.set(
        k,
        (r = {
          person,
          name: names.get(person) ?? "",
          day,
          scheduledMin: 0,
          workedMin: 0,
          lateMin: 0,
          deltaMin: 0,
          approval: "none",
        }),
      );
    return r;
  };
  for (const s of sched) get(s.person, s.day).scheduledMin += s.min;
  const sec = new Map<string, number>();
  for (const w of work) {
    const r = get(w.person, localDate(w.started, scope.zone));
    if (w.net !== null)
      sec.set(`${r.person}|${r.day}`, (sec.get(`${r.person}|${r.day}`) ?? 0) + Number(w.net));
    r.lateMin += w.late ?? 0;
    const st = w.ended === null ? "open" : w.state === "approved" ? "approved" : "pending";
    const order = { none: 0, approved: 1, pending: 2, open: 3 } as const;
    if (order[st] > order[r.approval]) r.approval = st;
  }
  for (const r of rows.values()) {
    r.workedMin = Math.floor((sec.get(`${r.person}|${r.day}`) ?? 0) / 60);
    r.deltaMin = r.workedMin - r.scheduledMin;
  }
  return [...rows.values()].sort((a, b) => a.day.localeCompare(b.day) || a.name.localeCompare(b.name, "fa"));
}

export function toCsv(header: string[], rows: (string | number)[][]) {
  const esc = (v: string | number) => {
    if (typeof v === "number") return String(v);
    const s = String(v);
    return /[",\n]/.test(s) || /^[=+\-@]/.test(s)
      ? `"${s.replace(/"/g, '""').replace(/^([=+\-@])/, "'$1")}"`
      : s;
  };
  return "\uFEFF" + [header, ...rows].map((r) => r.map(esc).join(",")).join("\r\n") + "\r\n";
}

export async function timeCsv(scope: Scope, from: string, until: string) {
  const rows = await timeReport(scope, from, until);
  return toCsv(
    ["branch", "person", "day", "scheduledMin", "workedMin", "lateMin", "deltaMin", "approval"],
    rows.map((r) => [
      scope.branchName,
      r.name,
      r.day,
      r.scheduledMin,
      r.workedMin,
      r.lateMin,
      r.deltaMin,
      r.approval,
    ]),
  );
}

export const _internals = { addDays };
