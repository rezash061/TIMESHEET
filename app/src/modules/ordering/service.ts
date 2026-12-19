import { z } from "zod";
import { one, pool, q, tx } from "@/shared/server/db";
import { AppError, conflict, domain, notFound } from "@/shared/server/errors";
import { audit, notify } from "@/shared/server/audit";
import { enqueue } from "@/shared/server/jobs";
import type { Guest } from "@/shared/server/handler";
import type { Scope } from "@/shared/server/authorize";
import { randomToken, sha256 } from "@/shared/server/crypto";
import { config } from "@/shared/server/config";
import { businessDay } from "@/shared/time/zone";
import { isOpen, nextOpening, type Window } from "@/shared/time/windows";
import { readTree } from "@/modules/catalog/service";
import { defaultProvider, gateway } from "@/modules/payments/gateway";
import { DEFAULT_POLICY } from "@/shared/server/authorize";

type BranchPublic = {
  org: string;
  id: string;
  name: string;
  slug: string;
  zone: string;
  hours: Window[];
  ordering: boolean;
  address: string;
  phone: string;
  theme: Record<string, string>;
  policy: { cutoffMin?: number };
};

export async function branchBySlug(slug: string) {
  const b = await one<BranchPublic>(
    pool(),
    `SELECT org,id,name,slug,zone,hours,ordering,address,phone,theme,policy FROM branches WHERE slug=$1`,
    [slug],
  );
  if (!b) throw notFound("شعبه");
  return b;
}

/** Public menu: only the current published versions and non-hidden items; no internal ids beyond what ordering needs. */
export async function publicMenu(slug: string, now = new Date()) {
  const b = await branchBySlug(slug);
  const menus = await q<{ id: string }>(
    pool(),
    `SELECT id FROM menus WHERE org=$1 AND branch=$2 AND state='published' ORDER BY name`,
    [b.org, b.id],
  );
  const trees = [];
  for (const m of menus) {
    const t = await readTree(pool(), { org: b.org, branch: b.id }, m.id, false);
    const windows = (t.windows as Window[]) ?? [];
    trees.push({ ...t, active: windows.length === 0 || isOpen(windows, b.zone, now) });
  }
  const open = isOpen(b.hours, b.zone, now);
  return {
    branch: { name: b.name, slug: b.slug, address: b.address, phone: b.phone, theme: b.theme, zone: b.zone },
    accepting: b.ordering && open,
    ordering: b.ordering,
    open,
    nextOpening: open ? null : nextOpening(b.hours, b.zone, now),
    menus: trees,
    fetchedAt: now.toISOString(),
    sandbox: config().sandbox,
  };
}

/** Exchange a table code for a guest session cookie (the code is then removed from the URL by the client). */
export async function visit(slug: string, code: string) {
  const b = await branchBySlug(slug);
  const t = await one<{ id: string; label: string; code_gen: number }>(
    pool(),
    `SELECT id,label,code_gen FROM cafe_tables WHERE org=$1 AND branch=$2 AND code_hash=$3 AND active`,
    [b.org, b.id, sha256(code)],
  );
  if (!t) throw new AppError("NOT_FOUND", "کد میز نامعتبر یا باطل شده است؛ QR روی میز را دوباره اسکن کنید");
  const nonce = randomToken(24);
  await q(
    pool(),
    `INSERT INTO guest_sessions(org,branch,nonce_hash,code_gen,expires,desk) VALUES($1,$2,$3,$4,now()+interval '6 hours',$5)`,
    [b.org, b.id, sha256(nonce), t.code_gen, t.id],
  );
  return { nonce, table: t.label, branch: b.name, slug: b.slug };
}

export async function peekTable(slug: string, code: string) {
  const b = await branchBySlug(slug);
  const t = await one<{ label: string }>(
    pool(),
    `SELECT label FROM cafe_tables WHERE org=$1 AND branch=$2 AND code_hash=$3 AND active`,
    [b.org, b.id, sha256(code)],
  );
  return { branch: b, table: t?.label ?? null };
}

export const CheckoutBody = z.object({
  menu: z.string().uuid(),
  menuRev: z.number().int(),
  expectedTotal: z.number().int().min(0),
  lines: z
    .array(
      z.object({
        variant: z.string().uuid(),
        modifiers: z.array(z.string().uuid()).max(20).default([]),
        qty: z.number().int().min(1).max(50),
        note: z.string().max(200).optional(),
      }),
    )
    .min(1)
    .max(40),
});

type ItemRow = {
  id: string;
  name: string;
  state: string;
  station: string;
  variants: { id: string; name: string; price: number }[];
  groups: {
    id: string;
    name: string;
    min: number;
    max: number;
    modifiers: { id: string; name: string; price: number; available: boolean }[];
  }[];
};

/** Server-side revalidation of table, service window, availability, choices, price and menu revision. */
export async function checkout(guest: Guest | undefined, body: z.infer<typeof CheckoutBody>) {
  if (!guest || guest.expired)
    throw new AppError("UNAUTHENTICATED", "نشست میز معتبر نیست؛ QR میز را دوباره اسکن کنید", {
      reason: "TABLE_SESSION",
    });
  return tx(async (c) => {
    const b = await one<BranchPublic & { next_order_no: number }>(
      c,
      `SELECT org,id,name,slug,zone,hours,ordering,policy,next_order_no FROM branches WHERE org=$1 AND id=$2 FOR UPDATE`,
      [guest.org, guest.branch],
    );
    if (!b!.ordering) throw domain("سفارش آنلاین در این شعبه فعال نیست");
    if (!isOpen(b!.hours, b!.zone))
      throw domain("خارج از ساعت پذیرش سفارش است", { nextOpening: nextOpening(b!.hours, b!.zone) });
    const desk = await one<{ label: string; active: boolean; code_gen: number }>(
      c,
      `SELECT label,active,code_gen FROM cafe_tables WHERE org=$1 AND branch=$2 AND id=$3`,
      [guest.org, guest.branch, guest.desk],
    );
    if (!desk?.active || desk.code_gen !== guest.codeGen)
      throw new AppError("UNAUTHENTICATED", "کد این میز تعویض شده است؛ QR جدید را اسکن کنید", {
        reason: "TABLE_SESSION",
      });
    const m = await one<{ rev: number; state: string; windows: Window[] }>(
      c,
      `SELECT rev,state,windows FROM menus WHERE org=$1 AND branch=$2 AND id=$3`,
      [guest.org, guest.branch, body.menu],
    );
    if (!m || m.state !== "published")
      throw conflict("منو تغییر کرده است؛ دوباره انتخاب کنید", { reason: "MENU_GONE" });
    if (m.windows.length && !isOpen(m.windows, b!.zone)) throw domain("این منو اکنون فعال نیست");
    const tree = await readTree(c, { org: guest.org, branch: guest.branch }, body.menu);
    const items = tree.categories.flatMap((ct) => ct.items as unknown as ItemRow[]);
    const byVariant = new Map<string, { item: ItemRow; variant: ItemRow["variants"][number] }>();
    for (const it of items) for (const v of it.variants) byVariant.set(v.id, { item: it, variant: v });
    const problems: { index: number; code: string; message: string }[] = [];
    const lines = body.lines.map((l, index) => {
      const hit = byVariant.get(l.variant);
      if (!hit) {
        problems.push({ index, code: "GONE", message: "این آیتم دیگر در منو نیست" });
        return null;
      }
      const { item, variant } = hit;
      if (item.state !== "available")
        problems.push({ index, code: "UNAVAILABLE", message: `${item.name} ناموجود است` });
      if (new Set(l.modifiers).size !== l.modifiers.length)
        problems.push({ index, code: "DUP", message: "گزینهٔ تکراری" });
      const chosen: { group: string; id: string; name: string; price: number }[] = [];
      for (const mid of l.modifiers) {
        const g = item.groups.find((g) => g.modifiers.some((md) => md.id === mid));
        const md = g?.modifiers.find((x) => x.id === mid);
        if (!g || !md) problems.push({ index, code: "OPTION", message: "گزینهٔ نامعتبر" });
        else if (!md.available) problems.push({ index, code: "OPTION", message: `${md.name} ناموجود است` });
        else chosen.push({ group: g.name, id: md.id, name: md.name, price: md.price });
      }
      for (const g of item.groups) {
        const n = l.modifiers.filter((x) => g.modifiers.some((md) => md.id === x)).length;
        if (n < g.min || n > g.max)
          problems.push({
            index,
            code: "GROUP",
            message: `انتخاب «${g.name}» باید بین ${g.min} و ${g.max} باشد`,
          });
      }
      const unit = variant.price + chosen.reduce((s, x) => s + x.price, 0);
      return {
        variant: variant.id,
        qty: l.qty,
        unit,
        note: l.note?.trim() || null,
        snapshot: {
          item: item.id,
          itemName: item.name,
          variantName: variant.name,
          variantPrice: variant.price,
          modifiers: chosen,
          station: item.station,
        },
      };
    });
    if (problems.length)
      throw new AppError("CONFLICT", "سبد با منوی فعلی سازگار نیست", { problems, menuRev: m.rev });
    const ok = lines.filter(Boolean) as NonNullable<(typeof lines)[number]>[];
    const total = ok.reduce((s, l) => s + l.unit * l.qty, 0);
    if (total <= 0) throw domain("سفارش با مبلغ صفر پذیرفته نمی‌شود");
    if (m.rev !== body.menuRev || total !== body.expectedTotal)
      throw new AppError("PRICE_CHANGED", "قیمت یا منو تغییر کرده است؛ سبد را دوباره تأیید کنید", {
        menuRev: m.rev,
        total,
        lines: ok.map((l, i) => ({ index: i, unit: l.unit })),
      });
    const number = b!.next_order_no;
    await q(c, `UPDATE branches SET next_order_no=next_order_no+1 WHERE org=$1 AND id=$2`, [
      guest.org,
      guest.branch,
    ]);
    const policy = { ...DEFAULT_POLICY, ...(b!.policy as object) };
    const o = await one<{ id: string }>(
      c,
      `INSERT INTO orders(org,branch,number,guest_hash,state,total,currency,business_day,table_label,menu_id,menu_rev,desk)
       VALUES($1,$2,$3,$4,'awaiting_payment',$5,'IRR',$6,$7,$8,$9,$10) RETURNING id`,
      [
        guest.org,
        guest.branch,
        number,
        guest.nonceHash,
        total,
        businessDay(new Date(), b!.zone, policy.cutoffMin),
        desk.label,
        body.menu,
        m.rev,
        guest.desk,
      ],
    );
    for (const l of ok)
      await q(
        c,
        `INSERT INTO order_lines(org,branch,snapshot,qty,unit_price,note,purchase,variant) VALUES($1,$2,$3,$4,$5,$6,$7,$8)`,
        [guest.org, guest.branch, JSON.stringify(l.snapshot), l.qty, l.unit, l.note, o!.id, l.variant],
      );
    await audit(c, { org: guest.org, branch: guest.branch }, `guest:${guest.id}`, "order.created", o!.id, {
      total,
      number,
    });
    return { id: o!.id, number, total, currency: "IRR", state: "awaiting_payment" };
  });
}

export async function guestOrder(guest: Guest | undefined, id: string) {
  if (!guest)
    throw new AppError("UNAUTHENTICATED", "برای پیگیری به صندوق مراجعه کنید", { reason: "NO_SESSION" });
  const o = await orderView(guest.org, guest.branch, id);
  // possession of a QR or order id is not enough: the order must belong to this guest nonce
  if (!o || o.guestHash !== guest.nonceHash) throw notFound("سفارش");
  const { guestHash: _g, ...rest } = o;
  return rest;
}

export async function orderView(org: string, branch: string, id: string) {
  const o = await one<Record<string, unknown> & { guestHash: string }>(
    pool(),
    `SELECT o.id,o.number,o.state,o.total,o.currency,o.table_label AS "table",o.created_at AS "createdAt",o.paid_at AS "paidAt",o.cancel_reason AS "cancelReason",
            o.attention,o.rev,o.guest_hash AS "guestHash",o.business_day::text AS "businessDay",b.name AS "branchName",b.slug,b.zone,
            (SELECT json_build_object('id',p.id,'state',p.state,'amount',p.amount,'reference',p.provider_ref,'verifiedAt',p.verified_at,'redirect',p.redirect_url)
               FROM payments p WHERE p.org=o.org AND p.branch=o.branch AND p.purchase=o.id ORDER BY (p.state='paid') DESC, p.created_at DESC LIMIT 1) AS payment,
            (SELECT json_build_object('id',r.id,'state',r.state,'amount',r.amount,'reference',r.external_ref,'confirmedAt',r.confirmed_at)
               FROM refunds r JOIN payments p ON p.org=r.org AND p.branch=r.branch AND p.id=r.payment WHERE p.org=o.org AND p.branch=o.branch AND p.purchase=o.id LIMIT 1) AS refund,
            coalesce((SELECT json_agg(json_build_object('id',l.id,'qty',l.qty,'unit',l.unit_price,'note',l.note,'snapshot',l.snapshot) ORDER BY l.created_at,l.id)
               FROM order_lines l WHERE l.org=o.org AND l.branch=o.branch AND l.purchase=o.id),'[]') AS lines
       FROM orders o JOIN branches b ON b.org=o.org AND b.id=o.branch WHERE o.org=$1 AND o.branch=$2 AND o.id=$3`,
    [org, branch, id],
  );
  return o;
}

/** Start (or resume) a payment attempt. A pending/unknown attempt blocks another charge. */
export async function pay(guest: Guest | undefined, id: string) {
  if (!guest) throw new AppError("UNAUTHENTICATED", "نشست میز معتبر نیست");
  const provider = defaultProvider();
  const gw = gateway(provider);
  const prep = await tx(async (c) => {
    const o = await one<{ state: string; total: number; guest_hash: string }>(
      c,
      `SELECT state,total,guest_hash FROM orders WHERE org=$1 AND branch=$2 AND id=$3 FOR UPDATE`,
      [guest.org, guest.branch, id],
    );
    if (!o || o.guest_hash !== guest.nonceHash) throw notFound("سفارش");
    if (o.state !== "awaiting_payment") throw conflict("این سفارش در انتظار پرداخت نیست", { state: o.state });
    const live = await one<{ id: string; state: string; redirect_url: string | null }>(
      c,
      `SELECT id,state,redirect_url FROM payments WHERE org=$1 AND branch=$2 AND purchase=$3 AND state IN ('pending','unknown','paid') FOR UPDATE`,
      [guest.org, guest.branch, id],
    );
    if (live?.state === "paid") throw conflict("این سفارش پرداخت شده است");
    if (live?.state === "unknown")
      throw new AppError("PAYMENT_UNKNOWN", "نتیجهٔ پرداخت قبلی هنوز مشخص نیست؛ تا استعلام صبر کنید", {
        payment: live.id,
      });
    if (live?.state === "pending" && live.redirect_url)
      return { resume: true as const, payment: live.id, redirect: live.redirect_url };
    if (live?.state === "pending")
      throw new AppError("PAYMENT_UNKNOWN", "تلاش پرداخت در حال آماده‌سازی است", { payment: live.id });
    const ref = crypto.randomUUID();
    const p = await one<{ id: string }>(
      c,
      `INSERT INTO payments(org,branch,provider,merchant_ref,amount,currency,state,purchase) VALUES($1,$2,$3,$4,$5,'IRR','pending',$6) RETURNING id`,
      [guest.org, guest.branch, provider, ref, o.total, id],
    );
    await audit(c, { org: guest.org, branch: guest.branch }, `guest:${guest.id}`, "payment.started", p!.id, {
      amount: o.total,
    });
    return { resume: false as const, payment: p!.id, merchantRef: ref, amount: o.total };
  });
  if (prep.resume) return { payment: prep.payment, redirect: prep.redirect };
  // network call outside of locks
  try {
    const r = await gw.create({
      merchantRef: prep.merchantRef,
      amount: prep.amount,
      currency: "IRR",
      merchant: gw.merchantFor(guest.branch),
      callbackUrl: `${config().APP_ORIGIN}/api/v1/payments/${provider}/callback`,
    });
    await q(
      pool(),
      `UPDATE payments SET provider_ref=$4, redirect_url=$5, rev=rev+1 WHERE org=$1 AND branch=$2 AND id=$3`,
      [guest.org, guest.branch, prep.payment, r.providerRef, r.redirectUrl],
    );
    return { payment: prep.payment, redirect: r.redirectUrl };
  } catch (e) {
    await q(
      pool(),
      `UPDATE payments SET state='failed', failure=$4, rev=rev+1 WHERE org=$1 AND branch=$2 AND id=$3 AND state='pending'`,
      [guest.org, guest.branch, prep.payment, "create_failed"],
    );
    throw e;
  }
}

/**
 * Verify a payment with the provider (server-side inquiry) and apply the result atomically.
 * Duplicate callbacks reach the same final state; exactly one fulfillment effect is produced.
 */
export async function settle(provider: string, providerRef: string, source: "callback" | "reconcile") {
  const p0 = await one<{ org: string; branch: string; id: string }>(
    pool(),
    `SELECT org,branch,id FROM payments WHERE provider=$1 AND provider_ref=$2`,
    [provider, providerRef],
  );
  if (!p0) throw notFound("پرداخت");
  const gw = gateway(provider);
  const inq = await gw.inquire(providerRef); // outside locks
  return tx(async (c) => {
    const o0 = await one<{ purchase: string }>(c, `SELECT purchase FROM payments WHERE org=$1 AND id=$2`, [
      p0.org,
      p0.id,
    ]);
    await one(c, `SELECT 1 FROM orders WHERE org=$1 AND branch=$2 AND id=$3 FOR UPDATE`, [
      p0.org,
      p0.branch,
      o0!.purchase,
    ]);
    const p = (await one<{
      id: string;
      state: string;
      amount: number;
      currency: string;
      purchase: string;
      merchant_ref: string;
    }>(
      c,
      `SELECT id,state,amount,currency,purchase,merchant_ref FROM payments WHERE org=$1 AND id=$2 FOR UPDATE`,
      [p0.org, p0.id],
    ))!;
    const s = { org: p0.org, branch: p0.branch };
    if (p.state === "paid" || p.state === "failed")
      return { payment: p.id, order: p.purchase, state: p.state, replay: true };
    const match =
      inq.amount === p.amount && inq.currency === p.currency && inq.merchant === gw.merchantFor(p0.branch);
    if (inq.status === "paid" && !match) {
      await q(
        c,
        `UPDATE payments SET state='unknown', failure='amount_mismatch', rev=rev+1 WHERE org=$1 AND id=$2`,
        [s.org, p.id],
      );
      await q(
        c,
        `UPDATE orders SET attention='payment_mismatch', rev=rev+1 WHERE org=$1 AND branch=$2 AND id=$3`,
        [s.org, s.branch, p.purchase],
      );
      await audit(c, s, `system:${source}`, "payment.mismatch", p.id, {
        expected: p.amount,
        reported: inq.amount,
      });
      return { payment: p.id, order: p.purchase, state: "unknown" };
    }
    if (inq.status === "paid") {
      await q(c, `UPDATE payments SET state='paid', verified_at=now(), rev=rev+1 WHERE org=$1 AND id=$2`, [
        s.org,
        p.id,
      ]);
      const ord = await one<{ state: string }>(
        c,
        `SELECT state FROM orders WHERE org=$1 AND branch=$2 AND id=$3`,
        [s.org, s.branch, p.purchase],
      );
      if (ord!.state === "awaiting_payment") {
        const soldout = await one<{ n: number }>(
          c,
          `SELECT count(*)::int AS n FROM order_lines l JOIN variants v ON v.org=l.org AND v.branch=l.branch AND v.id=l.variant
             JOIN items i ON i.org=v.org AND i.branch=v.branch AND i.id=v.item WHERE l.org=$1 AND l.branch=$2 AND l.purchase=$3 AND i.state<>'available'`,
          [s.org, s.branch, p.purchase],
        );
        await q(
          c,
          `UPDATE orders SET state='new', paid_at=now(), attention=$4, rev=rev+1 WHERE org=$1 AND branch=$2 AND id=$3`,
          [s.org, s.branch, p.purchase, soldout!.n ? "stock_after_payment" : null],
        );
        const ops = await q<{ id: string }>(
          c,
          `SELECT id FROM members WHERE org=$1 AND branch=$2 AND active AND (role='manager' OR 'orders.manage'=ANY(permissions))`,
          [s.org, s.branch],
        );
        for (const m of ops)
          await notify(c, s, m.id, "order.new", { title: "سفارش تازه" }, `/manage/${s.branch}/orders`);
      } else {
        // late payment for an order that is no longer awaiting payment → reconciliation case
        await q(
          c,
          `UPDATE orders SET attention='late_payment', rev=rev+1 WHERE org=$1 AND branch=$2 AND id=$3`,
          [s.org, s.branch, p.purchase],
        );
      }
      await audit(c, s, `system:${source}`, "payment.paid", p.id, { amount: p.amount, providerRef });
      return { payment: p.id, order: p.purchase, state: "paid" };
    }
    if (inq.status === "failed") {
      await q(c, `UPDATE payments SET state='failed', failure='declined', rev=rev+1 WHERE org=$1 AND id=$2`, [
        s.org,
        p.id,
      ]);
      await audit(c, s, `system:${source}`, "payment.failed", p.id, {});
      return { payment: p.id, order: p.purchase, state: "failed" };
    }
    // pending/unknown at the provider: never shown as success, reconciled asynchronously
    if (p.state === "pending")
      await q(c, `UPDATE payments SET state='unknown', rev=rev+1 WHERE org=$1 AND id=$2`, [s.org, p.id]);
    await enqueue(c, s, "reconcilePayment", { payment: p.id, provider, providerRef }, `reconcile:${p.id}`);
    return { payment: p.id, order: p.purchase, state: "unknown" };
  });
}

/* ---------------- operator side ---------------- */

export async function branchOrders(scope: Scope, tab: string) {
  const states: Record<string, string[]> = {
    new: ["new"],
    accepted: ["accepted"],
    preparing: ["preparing"],
    ready: ["ready"],
    history: ["served", "cancelled"],
    awaiting: ["awaiting_payment"],
    all: ["new", "accepted", "preparing", "ready"],
  };
  const st = states[tab] ?? states.all;
  return q(
    pool(),
    `SELECT o.id,o.number,o.state,o.total,o.table_label AS "table",o.created_at AS "createdAt",o.paid_at AS "paidAt",o.attention,o.rev,
            (SELECT p.state FROM payments p WHERE p.org=o.org AND p.branch=o.branch AND p.purchase=o.id ORDER BY (p.state='paid') DESC,p.created_at DESC LIMIT 1) AS payment,
            (SELECT r.state FROM refunds r JOIN payments p ON p.org=r.org AND p.branch=r.branch AND p.id=r.payment WHERE p.org=o.org AND p.branch=o.branch AND p.purchase=o.id LIMIT 1) AS refund,
            (SELECT sum(qty)::int FROM order_lines l WHERE l.org=o.org AND l.branch=o.branch AND l.purchase=o.id) AS count,
            (SELECT string_agg((l.snapshot->>'itemName'),'، ') FROM order_lines l WHERE l.org=o.org AND l.branch=o.branch AND l.purchase=o.id) AS summary
       FROM orders o WHERE o.org=$1 AND o.branch=$2 AND o.state=ANY($3::text[])
      ORDER BY ${tab === "history" ? "o.created_at DESC LIMIT 100" : "coalesce(o.paid_at,o.created_at)"}`,
    [scope.org, scope.branch, st],
  );
}

const NEXT: Record<string, string[]> = {
  awaiting_payment: ["cancelled"],
  new: ["accepted", "cancelled"],
  accepted: ["preparing", "cancelled"],
  preparing: ["ready"],
  ready: ["served"],
};

export async function transition(
  scope: Scope,
  id: string,
  body: { to: string; reason?: string },
  ifMatch?: number,
) {
  return tx(async (c) => {
    const o = await one<{ state: string; rev: number; total: number }>(
      c,
      `SELECT state,rev,total FROM orders WHERE org=$1 AND branch=$2 AND id=$3 FOR UPDATE`,
      [scope.org, scope.branch, id],
    );
    if (!o) throw notFound("سفارش");
    if (ifMatch !== undefined && ifMatch !== o.rev)
      throw new AppError("STALE_REVISION", "سفارش تغییر کرده است", { rev: o.rev, state: o.state });
    if (!(NEXT[o.state] ?? []).includes(body.to))
      throw conflict("این تغییر وضعیت مجاز نیست", { from: o.state, to: body.to });
    let refund: string | null = null;
    if (body.to === "cancelled") {
      if (!body.reason?.trim()) throw domain("دلیل لغو لازم است", { field: "reason" });
      const p = await one<{ id: string; state: string; amount: number }>(
        c,
        `SELECT id,state,amount FROM payments WHERE org=$1 AND branch=$2 AND purchase=$3 AND state IN ('pending','unknown','paid') FOR UPDATE`,
        [scope.org, scope.branch, id],
      );
      if (p && p.state !== "paid")
        throw new AppError("PAYMENT_UNKNOWN", "تلاش پرداخت معلق باید ابتدا تعیین تکلیف شود", {
          payment: p.id,
        });
      if (p?.state === "paid") {
        const r = await one<{ id: string }>(
          c,
          `INSERT INTO refunds(org,branch,state,amount,reason,payment,requested_by) VALUES($1,$2,'requested',$3,$4,$5,$6) RETURNING id`,
          [scope.org, scope.branch, p.amount, body.reason, p.id, scope.member],
        );
        refund = r!.id;
        await enqueue(c, scope, "refund", { refund: r!.id }, `refund:${r!.id}`);
      }
    }
    const r = await one<{ rev: number }>(
      c,
      `UPDATE orders SET state=$4, cancel_reason=coalesce($5,cancel_reason), rev=rev+1 WHERE org=$1 AND branch=$2 AND id=$3 RETURNING rev`,
      [scope.org, scope.branch, id, body.to, body.to === "cancelled" ? body.reason : null],
    );
    await audit(c, scope, scope.member, `order.${body.to}`, id, {
      from: o.state,
      reason: body.reason ?? null,
      refund,
    });
    return { id, state: body.to, rev: r!.rev, refund };
  });
}
