import { one, q, tx } from "@/shared/server/db";
import { AppError, conflict, domain, notFound } from "@/shared/server/errors";
import { audit, notify } from "@/shared/server/audit";
import { enqueue, registerJob, type JobRow } from "@/shared/server/jobs";
import type { Scope } from "@/shared/server/authorize";
import { getSchedule, liveContext } from "./context";
import { reasonsInPlan } from "../domain/eligibility";
import { REASON_FA, type Reason } from "../domain/types";

async function slotInfo(
  c: Parameters<typeof one>[0],
  s: { org: string; branch: string },
  slot: string,
  lock = false,
) {
  return one<{
    id: string;
    person: string | null;
    schedule: string;
    state: string;
    start: Date;
    end: Date;
    label: string;
  }>(
    c,
    `SELECT sl.id,sl.person,sh.schedule,sc.state,lower(sh.span) AS start,upper(sh.span) AS "end",sh.label
       FROM slots sl JOIN shifts sh ON sh.org=sl.org AND sh.branch=sl.branch AND sh.id=sl.shift
       JOIN schedules sc ON sc.org=sh.org AND sc.branch=sh.branch AND sc.id=sh.schedule
      WHERE sl.org=$1 AND sl.branch=$2 AND sl.id=$3 ${lock ? "FOR UPDATE OF sl" : ""}`,
    [s.org, s.branch, slot],
  );
}

/** Manager sends time-limited offers for an open slot of the current published schedule. */
export async function sendOffers(
  scope: Scope,
  slotId: string,
  body: { persons: string[]; expiresMin: number },
) {
  return tx(async (c) => {
    const s = await slotInfo(c, scope, slotId, true);
    if (!s) throw notFound("جایگاه");
    if (s.state !== "published") throw conflict("پیشنهاد فقط برای نسخهٔ منتشرشده ممکن است");
    if (s.person) throw conflict("این جایگاه پر است");
    if (new Date(s.start).getTime() <= Date.now()) throw conflict("این شیفت شروع شده است");
    const sc = await getSchedule(c, scope, s.schedule);
    const ctx = await liveContext(c, scope, sc);
    const slot = ctx.slots.find((x) => x.id === slotId)!;
    const persons = [...new Set(body.persons)];
    const ids: string[] = [];
    const expires = new Date(Math.min(Date.now() + body.expiresMin * 60000, new Date(s.start).getTime()));
    let rank = 0;
    for (const pid of persons) {
      rank++;
      const p = ctx.people.find((x) => x.id === pid);
      if (!p) throw domain("فرد انتخاب‌شده عضو فعال نیست");
      const rs = reasonsInPlan(p, slot, ctx.slots, { ...ctx.plan, [slotId]: null });
      if (rs.length)
        throw domain("این فرد برای جایگاه مجاز نیست", {
          person: pid,
          reasons: rs.map((r) => REASON_FA[r as Reason]),
        });
      const o = await one<{ id: string }>(
        c,
        `INSERT INTO offers(org,branch,state,expires,rank,slot,person,created_by) VALUES($1,$2,'pending',$3,$4,$5,$6,$7)
         ON CONFLICT (org,branch,slot,person) WHERE state='pending' DO UPDATE SET expires=EXCLUDED.expires, rev=offers.rev+1 RETURNING id`,
        [scope.org, scope.branch, expires, rank, slotId, pid, scope.member],
      );
      ids.push(o!.id);
      await notify(
        c,
        scope,
        pid,
        "offer",
        { title: "پیشنهاد شیفت جدید", text: "یک شیفت جایگزین برای شما پیشنهاد شده است" },
        `/me/offers/${o!.id}`,
      );
      await enqueue(
        c,
        scope,
        "expireOffer",
        { offer: o!.id },
        `expire:${o!.id}:${expires.getTime()}`,
        expires,
      );
    }
    await audit(c, scope, scope.member, "offers.sent", slotId, { count: ids.length, expires });
    return { offers: ids, expires };
  });
}

/** First valid acceptance wins; all constraints are re-checked under locks. */
export async function replyOffer(scope: Scope, offerId: string, body: { accept: boolean }) {
  return tx(async (c) => {
    await one(c, `SELECT 1 FROM branches WHERE org=$1 AND id=$2 FOR UPDATE`, [scope.org, scope.branch]);
    const off = await one<{
      id: string;
      state: string;
      person: string;
      slot: string;
      expired: boolean;
      created_by: string | null;
    }>(
      c,
      `SELECT id,state,person,slot,(expires<=now()) AS expired,created_by FROM offers WHERE org=$1 AND branch=$2 AND id=$3 FOR UPDATE`,
      [scope.org, scope.branch, offerId],
    );
    if (!off || off.person !== scope.member) throw notFound("پیشنهاد");
    if (off.state !== "pending")
      throw conflict(
        off.state === "superseded" ? "این جایگاه توسط فرد دیگری پر شد" : "این پیشنهاد دیگر فعال نیست",
        { state: off.state },
      );
    if (off.expired) {
      await q(c, `UPDATE offers SET state='expired', rev=rev+1 WHERE org=$1 AND branch=$2 AND id=$3`, [
        scope.org,
        scope.branch,
        offerId,
      ]);
      throw conflict("مهلت پیشنهاد تمام شده است", { state: "expired" });
    }
    if (!body.accept) {
      await q(
        c,
        `UPDATE offers SET state='declined', replied_at=now(), rev=rev+1 WHERE org=$1 AND branch=$2 AND id=$3`,
        [scope.org, scope.branch, offerId],
      );
      await audit(c, scope, scope.member, "offer.declined", offerId);
      return { state: "declined" };
    }
    const s = await slotInfo(c, scope, off.slot, true);
    if (!s) throw notFound("جایگاه");
    const week = await one<{ week: string }>(
      c,
      `SELECT week FROM schedules WHERE org=$1 AND branch=$2 AND id=$3`,
      [scope.org, scope.branch, s.schedule],
    );
    await one(c, `SELECT 1 FROM weeks WHERE org=$1 AND branch=$2 AND id=$3 FOR UPDATE`, [
      scope.org,
      scope.branch,
      week!.week,
    ]);
    if (s.state !== "published") throw conflict("نسخهٔ برنامه تغییر کرده است", { state: "superseded" });
    if (s.person) throw conflict("این جایگاه توسط فرد دیگری پر شد", { state: "superseded" });
    const sc = await getSchedule(c, scope, s.schedule);
    const ctx = await liveContext(c, scope, sc);
    const slot = ctx.slots.find((x) => x.id === off.slot)!;
    const p = ctx.people.find((x) => x.id === scope.member);
    const rs = p ? reasonsInPlan(p, slot, ctx.slots, ctx.plan) : ["skill"];
    if (rs.length)
      throw new AppError("DOMAIN_RULE", "پذیرش با قیود فعلی سازگار نیست", {
        reasons: rs.map((r) => REASON_FA[r as Reason]),
      });
    await q(c, `UPDATE slots SET person=$4, rev=rev+1, diagnosis=NULL WHERE org=$1 AND branch=$2 AND id=$3`, [
      scope.org,
      scope.branch,
      off.slot,
      scope.member,
    ]);
    await q(
      c,
      `INSERT INTO bookings(org,branch,span,blocking,slot,person)
       SELECT sl.org,sl.branch,sh.span,tstzrange(lower(sh.span),upper(sh.span)+make_interval(mins=>m.rest_min)),sl.id,sl.person
         FROM slots sl JOIN shifts sh ON sh.org=sl.org AND sh.branch=sl.branch AND sh.id=sl.shift
         JOIN members m ON m.org=sl.org AND m.branch=sl.branch AND m.id=sl.person WHERE sl.org=$1 AND sl.branch=$2 AND sl.id=$3`,
      [scope.org, scope.branch, off.slot],
    );
    await q(
      c,
      `UPDATE offers SET state='accepted', replied_at=now(), rev=rev+1 WHERE org=$1 AND branch=$2 AND id=$3`,
      [scope.org, scope.branch, offerId],
    );
    const others = await q<{ person: string }>(
      c,
      `UPDATE offers SET state='superseded', rev=rev+1 WHERE org=$1 AND branch=$2 AND slot=$3 AND state='pending' AND id<>$4 RETURNING person`,
      [scope.org, scope.branch, off.slot, offerId],
    );
    await q(c, `UPDATE weeks SET rev=rev+1 WHERE org=$1 AND branch=$2 AND id=$3`, [
      scope.org,
      scope.branch,
      week!.week,
    ]);
    await q(c, `UPDATE schedules SET rev=rev+1 WHERE org=$1 AND branch=$2 AND id=$3`, [
      scope.org,
      scope.branch,
      s.schedule,
    ]);
    for (const o of others)
      await notify(
        c,
        scope,
        o.person,
        "offer.closed",
        { title: "جایگاه پر شد", text: "پیشنهاد شیفت دیگر فعال نیست" },
        "/me/notices",
      );
    const managers = await q<{ id: string }>(
      c,
      `SELECT id FROM members WHERE org=$1 AND branch=$2 AND role='manager' AND active`,
      [scope.org, scope.branch],
    );
    for (const m of managers)
      await notify(
        c,
        scope,
        m.id,
        "offer.accepted",
        { title: "جایگاه باز پر شد", text: "یک پیشنهاد جایگزینی پذیرفته شد" },
        `/manage/${scope.branch}/leaves`,
      );
    await notify(
      c,
      scope,
      scope.member,
      "shift.assigned",
      { title: "شیفت به برنامهٔ شما اضافه شد" },
      "/me/shifts",
    );
    await audit(c, scope, scope.member, "offer.accepted", offerId, { slot: off.slot });
    return { state: "accepted", slot: off.slot };
  });
}

async function expireOffer(job: JobRow) {
  const id = (job.payload as { offer: string }).offer;
  return tx(async (c) => {
    const r = await one<{ slot: string; created_by: string | null }>(
      c,
      `UPDATE offers SET state='expired', rev=rev+1 WHERE org=$1 AND branch=$2 AND id=$3 AND state='pending' AND expires<=now() RETURNING slot,created_by`,
      [job.org, job.branch, id],
    );
    if (r?.created_by)
      await notify(
        c,
        { org: job.org, branch: job.branch },
        r.created_by,
        "offer.expired",
        { title: "مهلت پیشنهاد تمام شد", text: "جایگاه همچنان باز است" },
        `/manage/${job.branch}/coverage/${r.slot}`,
      );
    return { expired: !!r };
  });
}
registerJob("expireOffer", expireOffer);

export async function slotOffers(scope: Scope, slotId: string) {
  return q(
    (await import("@/shared/server/db")).pool(),
    `SELECT o.id,o.state,o.expires,o.rank,o.replied_at,o.person,a.display_name AS name FROM offers o
       JOIN members m ON m.org=o.org AND m.branch=o.branch AND m.id=o.person JOIN accounts a ON a.id=m.account
      WHERE o.org=$1 AND o.branch=$2 AND o.slot=$3 ORDER BY o.created_at DESC, o.rank`,
    [scope.org, scope.branch, slotId],
  );
}
