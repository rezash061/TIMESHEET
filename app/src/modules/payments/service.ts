import { one, pool, q, tx } from "@/shared/server/db";
import { AppError, conflict, domain, notFound } from "@/shared/server/errors";
import { audit } from "@/shared/server/audit";
import { registerJob, permanentError, type JobRow } from "@/shared/server/jobs";
import type { Scope } from "@/shared/server/authorize";
import { consumeStepUp } from "@/modules/notifications/stepup";
import { config } from "@/shared/server/config";
import { gateway } from "./gateway";
import { settle } from "@/modules/ordering/service";
import { toCsv } from "@/modules/attendance/service";

registerJob("reconcilePayment", async (job: JobRow) => {
  const p = job.payload as { payment: string; provider: string; providerRef: string };
  const r = await settle(p.provider, p.providerRef, "reconcile");
  if (r.state === "unknown") throw new Error("still unknown"); // retried with backoff (5s, 30s, 120s, 600s) then left for an operator
  return r;
});

registerJob("refund", async (job: JobRow) => {
  const id = (job.payload as { refund: string }).refund;
  const r = await one<{ state: string; amount: number; provider: string; provider_ref: string }>(
    pool(),
    `SELECT r.state,r.amount,p.provider,p.provider_ref FROM refunds r JOIN payments p ON p.org=r.org AND p.branch=r.branch AND p.id=r.payment WHERE r.org=$1 AND r.branch=$2 AND r.id=$3`,
    [job.org, job.branch, id],
  );
  if (!r) throw permanentError("refund missing");
  if (r.state !== "requested" && r.state !== "failed") return { state: r.state };
  await q(pool(), `UPDATE refunds SET state='processing', rev=rev+1 WHERE org=$1 AND branch=$2 AND id=$3`, [
    job.org,
    job.branch,
    id,
  ]);
  try {
    const out = await gateway(r.provider).refund({ providerRef: r.provider_ref, amount: r.amount });
    // the provider reference is recorded, but the refund stays "processing" until an operator confirms it
    await q(pool(), `UPDATE refunds SET external_ref=$4, rev=rev+1 WHERE org=$1 AND branch=$2 AND id=$3`, [
      job.org,
      job.branch,
      id,
      out.refundRef,
    ]);
    return { state: "processing", ref: out.refundRef };
  } catch (e) {
    await q(pool(), `UPDATE refunds SET state='failed', rev=rev+1 WHERE org=$1 AND branch=$2 AND id=$3`, [
      job.org,
      job.branch,
      id,
    ]);
    throw e;
  }
});

export async function listRefunds(scope: Scope) {
  return q(
    pool(),
    `SELECT r.id,r.state,r.amount,r.reason,r.external_ref AS reference,r.created_at AS "createdAt",r.confirmed_at AS "confirmedAt",r.rev,
            o.id AS "order",o.number,o.table_label AS "table",p.provider_ref AS "paymentRef"
       FROM refunds r JOIN payments p ON p.org=r.org AND p.branch=r.branch AND p.id=r.payment JOIN orders o ON o.org=p.org AND o.branch=p.branch AND o.id=p.purchase
      WHERE r.org=$1 AND r.branch=$2 ORDER BY (r.state='confirmed'), r.created_at DESC`,
    [scope.org, scope.branch],
  );
}

/** Manual confirmation requires a reconcilable reference (and a fresh step-up when the branch policy says so). */
export async function confirmRefund(
  scope: Scope,
  id: string,
  body: { reference: string; requestId: string },
  proof: string | null,
  ifMatch?: number,
) {
  return tx(async (c) => {
    if (scope.policy.stepUp.refund) await consumeStepUp(c, scope, "refund.confirm", body.requestId, proof);
    const r = await one<{ state: string; rev: number; external_ref: string | null }>(
      c,
      `SELECT state,rev,external_ref FROM refunds WHERE org=$1 AND branch=$2 AND id=$3 FOR UPDATE`,
      [scope.org, scope.branch, id],
    );
    if (!r) throw notFound("استرداد");
    if (ifMatch !== undefined && ifMatch !== r.rev)
      throw new AppError("STALE_REVISION", "استرداد تغییر کرده است", { rev: r.rev });
    if (r.state === "confirmed") throw conflict("این استرداد قبلاً تأیید شده است");
    if (r.state !== "processing") throw conflict("استرداد هنوز به درگاه ارسال نشده است", { state: r.state });
    const ref = body.reference.trim();
    if (!ref) throw domain("مرجع استرداد لازم است", { field: "reference" });
    if (r.external_ref && r.external_ref !== ref)
      throw domain("مرجع واردشده با مرجع درگاه مطابقت ندارد", { field: "reference" });
    const out = await one<{ rev: number }>(
      c,
      `UPDATE refunds SET state='confirmed', external_ref=$4, confirmed_at=now(), confirmed_by=$5, rev=rev+1 WHERE org=$1 AND branch=$2 AND id=$3 RETURNING rev`,
      [scope.org, scope.branch, id, ref, scope.member],
    );
    await audit(c, scope, scope.member, "refund.confirmed", id, { reference: ref });
    return { id, state: "confirmed", rev: out!.rev };
  });
}

export async function retryRefund(scope: Scope, id: string) {
  return tx(async (c) => {
    const r = await one<{ state: string }>(
      c,
      `SELECT state FROM refunds WHERE org=$1 AND branch=$2 AND id=$3 FOR UPDATE`,
      [scope.org, scope.branch, id],
    );
    if (!r) throw notFound("استرداد");
    if (r.state !== "failed") throw conflict("فقط استرداد ناموفق قابل اجرای مجدد است");
    await q(c, `UPDATE refunds SET state='requested', rev=rev+1 WHERE org=$1 AND branch=$2 AND id=$3`, [
      scope.org,
      scope.branch,
      id,
    ]);
    const { enqueue } = await import("@/shared/server/jobs");
    await enqueue(c, scope, "refund", { refund: id }, `refund:${id}:${Date.now()}`);
    return { id, state: "requested" };
  });
}

export async function reconciliation(scope: Scope) {
  const unknown = await q(
    pool(),
    `SELECT p.id,p.state,p.amount,p.provider,p.provider_ref AS reference,p.created_at AS "createdAt",p.failure,o.id AS "order",o.number,o.state AS "orderState",o.attention
       FROM payments p JOIN orders o ON o.org=p.org AND o.branch=p.branch AND o.id=p.purchase
      WHERE p.org=$1 AND p.branch=$2 AND (p.state IN ('pending','unknown') OR o.attention IS NOT NULL) ORDER BY p.created_at`,
    [scope.org, scope.branch],
  );
  return { payments: unknown, refunds: await listRefunds(scope) };
}

/** Operator-triggered inquiry for one unclear payment. */
export async function inquirePayment(scope: Scope, id: string) {
  const p = await one<{ provider: string; provider_ref: string | null }>(
    pool(),
    `SELECT provider,provider_ref FROM payments WHERE org=$1 AND branch=$2 AND id=$3`,
    [scope.org, scope.branch, id],
  );
  if (!p?.provider_ref) throw notFound("پرداخت");
  return settle(p.provider, p.provider_ref, "reconcile");
}

/** Sales: successful payments and confirmed refunds are reported separately by the date of the event (business day). */
export async function salesReport(scope: Scope, from: string, until: string) {
  const cutoff = scope.policy.cutoffMin;
  const rows = await q<{ day: string; kind: string; count: number; amount: number }>(
    pool(),
    `WITH ev AS (
       SELECT (timezone($3, p.verified_at) - make_interval(mins=>$5))::date AS day, 'paid' AS kind, p.amount FROM payments p
        WHERE p.org=$1 AND p.branch=$2 AND p.state='paid'
       UNION ALL
       SELECT (timezone($3, r.confirmed_at) - make_interval(mins=>$5))::date, 'refund', r.amount FROM refunds r
        WHERE r.org=$1 AND r.branch=$2 AND r.state='confirmed')
     SELECT day::text AS day, kind, count(*)::int AS count, sum(amount)::bigint AS amount FROM ev WHERE day>=$4::date AND day<$6::date GROUP BY 1,2 ORDER BY 1,2`,
    [scope.org, scope.branch, scope.zone, from, cutoff, until],
  );
  const days = new Map<
    string,
    { day: string; paidCount: number; paid: number; refundCount: number; refunded: number; net: number }
  >();
  for (const r of rows) {
    const d = days.get(r.day) ?? { day: r.day, paidCount: 0, paid: 0, refundCount: 0, refunded: 0, net: 0 };
    if (r.kind === "paid") ((d.paid += Number(r.amount)), (d.paidCount += r.count));
    else ((d.refunded += Number(r.amount)), (d.refundCount += r.count));
    d.net = d.paid - d.refunded;
    days.set(r.day, d);
  }
  const list = [...days.values()];
  const pending = await one<{ n: number; amount: number }>(
    pool(),
    `SELECT count(*)::int AS n, coalesce(sum(amount),0)::bigint AS amount FROM payments WHERE org=$1 AND branch=$2 AND state IN ('pending','unknown')`,
    [scope.org, scope.branch],
  );
  return {
    days: list,
    totals: list.reduce(
      (t, d) => ({ paid: t.paid + d.paid, refunded: t.refunded + d.refunded, net: t.net + d.net }),
      { paid: 0, refunded: 0, net: 0 },
    ),
    pending: pending!,
  };
}

export async function salesCsv(scope: Scope, from: string, until: string) {
  const r = await salesReport(scope, from, until);
  return toCsv(
    ["branch", "businessDay", "paidCount", "paidIRR", "refundCount", "refundedIRR", "netIRR"],
    r.days.map((d) => [scope.branchName, d.day, d.paidCount, d.paid, d.refundCount, d.refunded, d.net]),
  );
}

/* ---------------- sandbox provider console (APP_MODE=sandbox only) ---------------- */

export async function sandboxTxn(ref: string) {
  if (!config().sandbox) throw notFound("تراکنش");
  const t = await one<{ ref: string; amount: number; currency: string; status: string; merchant: string }>(
    pool(),
    `SELECT ref,amount,currency,status,merchant FROM sandbox_gateway_txns WHERE ref=$1`,
    [ref],
  );
  if (!t) throw notFound("تراکنش");
  const p = await one<{ purchase: string; number: number; branch: string }>(
    pool(),
    `SELECT p.purchase,o.number,b.name AS branch FROM payments p JOIN orders o ON o.org=p.org AND o.branch=p.branch AND o.id=p.purchase JOIN branches b ON b.org=o.org AND b.id=o.branch WHERE p.provider='sandbox' AND p.provider_ref=$1`,
    [ref],
  );
  return { ...t, order: p?.purchase, number: p?.number, branch: p?.branch };
}

export async function sandboxDecide(
  ref: string,
  outcome: "success" | "failure" | "pending" | "delayed" | "duplicate" | "mismatch",
) {
  if (!config().sandbox) throw notFound("تراکنش");
  const map: Record<string, [string, string]> = {
    success: ["paid", "null"],
    duplicate: ["paid", "null"],
    failure: ["failed", "null"],
    pending: ["pending", "null"],
    delayed: ["pending", "now()+interval '20 seconds'"],
    mismatch: ["paid", "null"],
  };
  const [status, confirmAt] = map[outcome];
  const r = await q(
    pool(),
    `UPDATE sandbox_gateway_txns SET status=$2, scenario=$3, confirm_at=${confirmAt}, reported_amount=CASE WHEN $3='mismatch' THEN amount-10000 ELSE NULL END
      WHERE ref=$1 AND status IN ('created','pending') RETURNING ref`,
    [ref, status, outcome],
  );
  if (!r.length) throw conflict("این تراکنش قبلاً نهایی شده است");
  return { ref, outcome };
}

/** Operator-initiated full refund of a paid order (pilot: full amount only). */
export async function requestRefund(scope: Scope, orderId: string, body: { reason: string }) {
  return tx(async (c) => {
    await one(c, `SELECT 1 FROM orders WHERE org=$1 AND branch=$2 AND id=$3 FOR UPDATE`, [
      scope.org,
      scope.branch,
      orderId,
    ]);
    const p = await one<{ id: string; amount: number }>(
      c,
      `SELECT id,amount FROM payments WHERE org=$1 AND branch=$2 AND purchase=$3 AND state='paid'`,
      [scope.org, scope.branch, orderId],
    );
    if (!p) throw conflict("این سفارش پرداخت موفق ندارد");
    const ex = await one(c, `SELECT 1 FROM refunds WHERE org=$1 AND branch=$2 AND payment=$3`, [
      scope.org,
      scope.branch,
      p.id,
    ]);
    if (ex) throw conflict("برای این پرداخت قبلاً استرداد ثبت شده است");
    if (!body.reason.trim()) throw domain("دلیل استرداد لازم است", { field: "reason" });
    const r = await one<{ id: string }>(
      c,
      `INSERT INTO refunds(org,branch,state,amount,reason,payment,requested_by) VALUES($1,$2,'requested',$3,$4,$5,$6) RETURNING id`,
      [scope.org, scope.branch, p.amount, body.reason, p.id, scope.member],
    );
    const { enqueue } = await import("@/shared/server/jobs");
    await enqueue(c, scope, "refund", { refund: r!.id }, `refund:${r!.id}`);
    await audit(c, scope, scope.member, "refund.requested", r!.id, { order: orderId, amount: p.amount });
    return { id: r!.id, state: "requested", amount: p.amount };
  });
}
