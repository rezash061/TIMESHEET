import { one, pool, q, tx } from "@/shared/server/db";
import { AppError, conflict, notFound } from "@/shared/server/errors";
import { audit } from "@/shared/server/audit";
import type { Scope } from "@/shared/server/authorize";
import { orderView } from "@/modules/ordering/service";

type Line = {
  qty: number;
  unit: number;
  note: string | null;
  snapshot: {
    itemName: string;
    variantName: string;
    modifiers: { name: string; price: number }[];
    station: string;
  };
};

/** Create a print document. Station tickets carry no prices. Reprints get a new record with increasing copy_no. */
export async function createPrint(
  scope: Scope,
  orderId: string,
  body: { kind: "receipt" | "station"; station?: string },
) {
  return tx(async (c) => {
    await one(c, `SELECT 1 FROM orders WHERE org=$1 AND branch=$2 AND id=$3 FOR UPDATE`, [
      scope.org,
      scope.branch,
      orderId,
    ]);
    const o = await orderView(scope.org, scope.branch, orderId);
    if (!o) throw notFound("سفارش");
    if (o.state === "awaiting_payment") throw conflict("سفارش پرداخت‌نشده چاپ نمی‌شود");
    const lines = (o.lines as Line[]).filter(
      (l) => body.kind === "receipt" || !body.station || l.snapshot.station === body.station,
    );
    if (!lines.length) throw conflict("برای این ایستگاه قلمی وجود ندارد");
    const station = body.kind === "station" ? (body.station ?? "all") : null;
    const n = await one<{ n: number }>(
      c,
      `SELECT coalesce(max(copy_no),0)+1 AS n FROM print_jobs WHERE org=$1 AND branch=$2 AND purchase=$3 AND kind=$4 AND station IS NOT DISTINCT FROM $5`,
      [scope.org, scope.branch, orderId, body.kind, station],
    );
    const payload =
      body.kind === "receipt"
        ? {
            kind: "receipt",
            branch: o.branchName,
            table: o.table,
            number: o.number,
            createdAt: o.createdAt,
            zone: o.zone,
            total: o.total,
            payment: o.payment,
            refund: o.refund,
            state: o.state,
            lines: lines.map((l) => ({
              qty: l.qty,
              unit: l.unit,
              name: l.snapshot.itemName,
              variant: l.snapshot.variantName,
              modifiers: l.snapshot.modifiers.map((m) => m.name),
              note: l.note,
            })),
            tracking: String(o.id).slice(0, 8),
          }
        : {
            kind: "station",
            station,
            table: o.table,
            number: o.number,
            createdAt: o.createdAt,
            zone: o.zone,
            lines: lines.map((l) => ({
              qty: l.qty,
              name: l.snapshot.itemName,
              variant: l.snapshot.variantName,
              modifiers: l.snapshot.modifiers.map((m) => m.name),
              note: l.note,
            })),
          };
    const r = await one<{ id: string }>(
      c,
      `INSERT INTO print_jobs(org,branch,kind,station,state,copy_no,payload,purchase,operator_id) VALUES($1,$2,$3,$4,'queued',$5,$6,$7,$8) RETURNING id`,
      [scope.org, scope.branch, body.kind, station, n!.n, JSON.stringify(payload), orderId, scope.member],
    );
    await audit(c, scope, scope.member, "print.created", r!.id, { kind: body.kind, copy: n!.n });
    return { id: r!.id, copyNo: n!.n, duplicate: n!.n > 1 };
  });
}

export async function getPrint(scope: Scope, id: string) {
  const p = await one(
    pool(),
    `SELECT id,kind,station,state,copy_no AS "copyNo",payload,failure,purchase AS "order",created_at AS "createdAt",rev FROM print_jobs WHERE org=$1 AND branch=$2 AND id=$3`,
    [scope.org, scope.branch, id],
  );
  if (!p) throw notFound("سند چاپ");
  return p;
}

const PNEXT: Record<string, string[]> = {
  queued: ["opened", "failed"],
  opened: ["confirmed", "failed"],
  failed: [],
  confirmed: [],
};

/** Opening the dialog is not proof of printing; the operator confirms or reports failure. Payment/order are untouched. */
export async function updatePrint(
  scope: Scope,
  id: string,
  body: { state: "opened" | "confirmed" | "failed"; failure?: string },
  ifMatch?: number,
) {
  return tx(async (c) => {
    const p = await one<{ state: string; rev: number }>(
      c,
      `SELECT state,rev FROM print_jobs WHERE org=$1 AND branch=$2 AND id=$3 FOR UPDATE`,
      [scope.org, scope.branch, id],
    );
    if (!p) throw notFound("سند چاپ");
    if (ifMatch !== undefined && ifMatch !== p.rev)
      throw new AppError("STALE_REVISION", "سند چاپ تغییر کرده است", { rev: p.rev });
    if (!PNEXT[p.state].includes(body.state))
      throw conflict("این تغییر وضعیت چاپ مجاز نیست", { from: p.state });
    const r = await one<{ rev: number }>(
      c,
      `UPDATE print_jobs SET state=$4, failure=$5, rev=rev+1 WHERE org=$1 AND branch=$2 AND id=$3 RETURNING rev`,
      [scope.org, scope.branch, id, body.state, body.failure ?? null],
    );
    await audit(c, scope, scope.member, `print.${body.state}`, id, { failure: body.failure ?? null });
    return { id, state: body.state, rev: r!.rev };
  });
}

export async function listPrints(scope: Scope, order?: string) {
  return q(
    pool(),
    `SELECT pj.id,pj.kind,pj.station,pj.state,pj.copy_no AS "copyNo",pj.failure,pj.created_at AS "createdAt",pj.purchase AS "order",o.number
       FROM print_jobs pj JOIN orders o ON o.org=pj.org AND o.branch=pj.branch AND o.id=pj.purchase
      WHERE pj.org=$1 AND pj.branch=$2 AND ($3::uuid IS NULL OR pj.purchase=$3) ORDER BY pj.created_at DESC LIMIT 200`,
    [scope.org, scope.branch, order ?? null],
  );
}
