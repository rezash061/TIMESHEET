import { one, q, tx } from "@/shared/server/db";
import { AppError, conflict, domain, notFound } from "@/shared/server/errors";
import { audit, notify } from "@/shared/server/audit";
import type { Scope } from "@/shared/server/authorize";
import { bumpInputRev } from "../infra/repository";

export async function requestLeave(
  scope: Scope,
  body: { start: string; end: string; reason?: string; slot?: string },
) {
  const start = new Date(body.start),
    end = new Date(body.end);
  if (!(end > start)) throw domain("پایان مرخصی باید بعد از شروع باشد");
  if (end.getTime() - start.getTime() > 31 * 86400e3) throw domain("بازهٔ مرخصی حداکثر ۳۱ روز است");
  return tx(async (c) => {
    const r = await one<{ id: string }>(
      c,
      `INSERT INTO leaves(org,branch,span,state,reason,person) VALUES($1,$2,tstzrange($3,$4),'pending',$5,$6) RETURNING id`,
      [scope.org, scope.branch, start, end, body.reason?.slice(0, 500) || null, scope.member],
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
        "leave.requested",
        { title: "درخواست مرخصی تازه" },
        `/manage/${scope.branch}/leaves`,
      );
    await audit(c, scope, scope.member, "leave.requested", r!.id, {});
    return { id: r!.id, state: "pending" };
  });
}

export async function cancelLeave(scope: Scope, id: string) {
  return tx(async (c) => {
    const r = await one<{ id: string }>(
      c,
      `UPDATE leaves SET state='cancelled', rev=rev+1 WHERE org=$1 AND branch=$2 AND id=$3 AND person=$4 AND state='pending' RETURNING id`,
      [scope.org, scope.branch, id, scope.member],
    );
    if (!r) throw conflict("فقط درخواست در انتظار قابل لغو است");
    return { id, state: "cancelled" };
  });
}

/**
 * Approval opens every intersecting future slot (even partial overlap), releases bookings, locks and old offers,
 * and records before/after in the audit log. A shift that is already running is left for manual review.
 */
export async function decideLeave(
  scope: Scope,
  id: string,
  body: { approve: boolean; note?: string },
  ifMatch?: number,
) {
  return tx(async (c) => {
    await one(c, `SELECT 1 FROM branches WHERE org=$1 AND id=$2 FOR UPDATE`, [scope.org, scope.branch]);
    const lv = await one<{ id: string; state: string; person: string; rev: number; start: Date; end: Date }>(
      c,
      `SELECT id,state,person,rev,lower(span) AS start,upper(span) AS "end" FROM leaves WHERE org=$1 AND branch=$2 AND id=$3 FOR UPDATE`,
      [scope.org, scope.branch, id],
    );
    if (!lv) throw notFound("درخواست مرخصی");
    if (ifMatch !== undefined && ifMatch !== lv.rev)
      throw new AppError("STALE_REVISION", "درخواست تغییر کرده است", { rev: lv.rev });
    if (lv.state !== "pending") throw conflict("برای این درخواست قبلاً تصمیم گرفته شده است");
    if (!body.approve) {
      await q(
        c,
        `UPDATE leaves SET state='rejected', reviewer=$4, decided_at=now(), rev=rev+1 WHERE org=$1 AND branch=$2 AND id=$3`,
        [scope.org, scope.branch, id, scope.member],
      );
      await notify(c, scope, lv.person, "leave.decided", { title: "درخواست مرخصی رد شد" }, "/me/leaves");
      await audit(c, scope, scope.member, "leave.rejected", id, {});
      return { id, state: "rejected", opened: [], running: [] };
    }
    const hit = await q<{
      slot: string;
      booking: string;
      running: boolean;
      week: string;
      schedule: string;
      locked: boolean;
    }>(
      c,
      `SELECT b.slot,b.id AS booking,lower(b.span)<=now() AS running,sc.week,sc.id AS schedule,sl.locked
         FROM bookings b JOIN slots sl ON sl.org=b.org AND sl.branch=b.branch AND sl.id=b.slot
         JOIN shifts sh ON sh.org=sl.org AND sh.branch=sl.branch AND sh.id=sl.shift
         JOIN schedules sc ON sc.org=sh.org AND sc.branch=sh.branch AND sc.id=sh.schedule
        WHERE b.org=$1 AND b.branch=$2 AND b.person=$3 AND b.span && tstzrange($4,$5) AND upper(b.span)>now()
        ORDER BY lower(b.span) FOR UPDATE OF b, sl`,
      [scope.org, scope.branch, lv.person, lv.start, lv.end],
    );
    const opened = hit.filter((h) => !h.running);
    const running = hit.filter((h) => h.running);
    for (const h of opened) {
      await q(c, `DELETE FROM bookings WHERE org=$1 AND branch=$2 AND id=$3`, [
        scope.org,
        scope.branch,
        h.booking,
      ]);
      await q(
        c,
        `UPDATE slots SET person=NULL, locked=false, rev=rev+1 WHERE org=$1 AND branch=$2 AND id=$3`,
        [scope.org, scope.branch, h.slot],
      );
      await q(
        c,
        `UPDATE offers SET state='superseded', rev=rev+1 WHERE org=$1 AND branch=$2 AND slot=$3 AND state='pending'`,
        [scope.org, scope.branch, h.slot],
      );
      await audit(c, scope, scope.member, "slot.opened_by_leave", h.slot, {
        before: lv.person,
        after: null,
        wasLocked: h.locked,
        leave: id,
      });
    }
    for (const w of new Set(opened.map((h) => h.week)))
      await q(c, `UPDATE weeks SET rev=rev+1 WHERE org=$1 AND branch=$2 AND id=$3`, [
        scope.org,
        scope.branch,
        w,
      ]);
    for (const s of new Set(opened.map((h) => h.schedule)))
      await q(c, `UPDATE schedules SET rev=rev+1 WHERE org=$1 AND branch=$2 AND id=$3`, [
        scope.org,
        scope.branch,
        s,
      ]);
    await q(
      c,
      `UPDATE leaves SET state='approved', reviewer=$4, decided_at=now(), rev=rev+1 WHERE org=$1 AND branch=$2 AND id=$3`,
      [scope.org, scope.branch, id, scope.member],
    );
    await bumpInputRev(c, scope);
    await notify(c, scope, lv.person, "leave.decided", { title: "درخواست مرخصی تأیید شد" }, "/me/leaves");
    await audit(c, scope, scope.member, "leave.approved", id, {
      opened: opened.map((h) => h.slot),
      running: running.map((h) => h.slot),
    });
    return { id, state: "approved", opened: opened.map((h) => h.slot), running: running.map((h) => h.slot) };
  });
}

/** Manager list: reason is visible to managers only; never included in group notifications. */
export async function listLeaves(scope: Scope, mine: boolean) {
  const { pool } = await import("@/shared/server/db");
  return q(
    pool(),
    `SELECT l.id,l.state,lower(l.span) AS start,upper(l.span) AS "end",l.rev,l.created_at,l.decided_at,
            ${mine || scope.role === "manager" ? "l.reason" : "NULL AS reason"}, l.person, a.display_name AS name,
            (SELECT count(*)::int FROM bookings b WHERE b.org=l.org AND b.branch=l.branch AND b.person=l.person AND b.span && l.span) AS impact
       FROM leaves l JOIN members m ON m.org=l.org AND m.branch=l.branch AND m.id=l.person JOIN accounts a ON a.id=m.account
      WHERE l.org=$1 AND l.branch=$2 AND ($3::uuid IS NULL OR l.person=$3)
      ORDER BY (l.state='pending') DESC, lower(l.span)`,
    [scope.org, scope.branch, mine ? scope.member : null],
  );
}
