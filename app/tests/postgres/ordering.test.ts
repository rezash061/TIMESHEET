import { beforeAll, describe, expect, it } from "vitest";
import { branchId, call, login, one, pool, q, type Who } from "./helpers";
import { tableCode } from "@/modules/catalog/service";
import * as visit from "@/app/api/v1/public/[slug]/visit/route";
import * as menu from "@/app/api/v1/public/[slug]/menu/route";
import * as checkout from "@/app/api/v1/checkout/route";
import * as order from "@/app/api/v1/orders/[id]/route";
import * as pay from "@/app/api/v1/orders/[id]/pay/route";
import * as callback from "@/app/api/v1/payments/[provider]/callback/route";
import * as gateway from "@/app/api/sandbox/gateway/[ref]/route";
import * as branchOrder from "@/app/api/v1/branches/[branch]/orders/[id]/route";
import * as transition from "@/app/api/v1/branches/[branch]/orders/[id]/transition/route";

const SLUG = "sarv-markazi";
let b: { id: string; org: string };
let amir: Who, mahsa: Who, nima: Who;

beforeAll(async () => {
  b = await branchId(SLUG);
  amir = await login("amir@sarv.example");
  mahsa = await login("mahsa@naranj.example");
  nima = await login("nima@sarv.example");
  // Fixture: keep the branch open around the clock so that ordering tests do not depend on wall-clock time.
  const allDay = Array.from({ length: 7 }, (_, weekday) => ({ weekday, start: 0, end: 1440 }));
  await q(pool(), `UPDATE branches SET hours=$2, ordering=true WHERE id=$1`, [b.id, JSON.stringify(allDay)]);
});

async function sitAt(label: string) {
  const t = (await one<{ id: string; code_gen: number }>(
    pool(),
    `SELECT id,code_gen FROM cafe_tables WHERE branch=$1 AND label=$2`,
    [b.id, label],
  ))!;
  const r = await call(visit.POST, {
    path: `/api/v1/public/${SLUG}/visit`,
    params: { slug: SLUG },
    body: { code: tableCode(t.id, t.code_gen) },
    idem: false,
  });
  expect(r.status).toBe(200);
  expect(r.cookies.sarv_guest).toBeTruthy();
  return { token: r.cookies.sarv_guest, table: t.id };
}

async function latte() {
  const m = await call(menu.GET, { path: `/api/v1/public/${SLUG}/menu`, params: { slug: SLUG } });
  expect(m.status).toBe(200);
  for (const t of m.body.menus)
    for (const c of t.categories)
      for (const i of c.items)
        if (i.name.includes("لاته") && i.state === "available")
          return {
            menu: t.id as string,
            rev: t.rev as number,
            variant: i.variants[0].id as string,
            price: i.variants[0].price as number,
          };
  throw new Error("latte not found in public menu");
}

async function placeOrder(guest: string) {
  const l = await latte();
  const r = await call(checkout.POST, {
    path: `/api/v1/checkout`,
    guest,
    body: {
      menu: l.menu,
      menuRev: l.rev,
      expectedTotal: l.price,
      lines: [{ variant: l.variant, qty: 1, modifiers: [] }],
    },
  });
  expect(r.status, JSON.stringify(r.body)).toBe(201);
  return { id: (r.body.id ?? r.body.order) as string, price: l.price };
}

async function startPayment(guest: string, id: string) {
  const r = await call(pay.POST, { method: "POST", path: `/api/v1/orders/${id}/pay`, params: { id }, guest });
  expect(r.status, JSON.stringify(r.body)).toBe(200);
  const ref = (r.body.redirect as string).split("/").pop()!;
  return ref;
}

describe("guest ordering and sandbox payments", () => {
  it("detects price drift at checkout (PRICE_CHANGED)", async () => {
    const g = await sitAt("3");
    const l = await latte();
    const r = await call(checkout.POST, {
      path: `/api/v1/checkout`,
      guest: g.token,
      body: {
        menu: l.menu,
        menuRev: l.rev,
        expectedTotal: l.price - 1000,
        lines: [{ variant: l.variant, qty: 1, modifiers: [] }],
      },
    });
    expect(r.status).toBe(409);
    expect(r.body.error.code).toBe("PRICE_CHANGED");
  });

  it("requires a table session to check out", async () => {
    const l = await latte();
    const r = await call(checkout.POST, {
      path: `/api/v1/checkout`,
      body: {
        menu: l.menu,
        menuRev: l.rev,
        expectedTotal: l.price,
        lines: [{ variant: l.variant, qty: 1, modifiers: [] }],
      },
    });
    expect(r.status).toBe(401);
  });

  it("table 7 latte: verified once even when the callback is delivered repeatedly and concurrently", async () => {
    const g = await sitAt("7");
    const o = await placeOrder(g.token);
    const ref = await startPayment(g.token, o.id);
    const d = await call(gateway.POST, {
      path: `/api/sandbox/gateway/${ref}`,
      params: { ref },
      body: { outcome: "duplicate" },
      idem: false,
    });
    expect(d.status).toBe(200);
    const cb = () =>
      call(callback.GET, {
        path: `/api/v1/payments/sandbox/callback?ref=${ref}`,
        params: { provider: "sandbox" },
      });
    const cbPost = () =>
      call(callback.POST, {
        path: `/api/v1/payments/sandbox/callback`,
        params: { provider: "sandbox" },
        body: { ref, status: "paid", amount: 1 },
        idem: false,
      });
    const rs = await Promise.all([cb(), cb(), cbPost(), cbPost()]);
    for (const r of rs) expect([200, 303]).toContain(r.status);
    const pay = await q<{ state: string }>(pool(), `SELECT state FROM payments WHERE purchase=$1`, [o.id]);
    expect(pay.map((p) => p.state)).toEqual(["paid"]);
    const effects = await one<{ n: number }>(
      pool(),
      `SELECT count(*)::int AS n FROM audit_log WHERE action='payment.paid' AND entity=(SELECT id FROM payments WHERE purchase=$1)`,
      [o.id],
    );
    expect(effects!.n).toBe(1);
    const alerts = await one<{ n: number }>(
      pool(),
      `SELECT count(*)::int AS n FROM notifications WHERE kind='order.new' AND branch=$1 AND created_at > now()-interval '1 minute'
         AND person=(SELECT m.id FROM members m JOIN accounts a ON a.id=m.account WHERE a.email='amir@sarv.example' AND m.branch=$1)`,
      [b.id],
    );
    expect(alerts!.n).toBe(1);
    const view = await call(order.GET, {
      path: `/api/v1/orders/${o.id}`,
      params: { id: o.id },
      guest: g.token,
    });
    expect(view.status).toBe(200);
    expect(view.body.state ?? view.body.order?.state).toBe("new");
  });

  it("never marks a payment paid when the provider reports a different amount", async () => {
    const g = await sitAt("8");
    const o = await placeOrder(g.token);
    const ref = await startPayment(g.token, o.id);
    await call(gateway.POST, {
      path: `/api/sandbox/gateway/${ref}`,
      params: { ref },
      body: { outcome: "mismatch" },
      idem: false,
    });
    const r = await call(callback.GET, {
      path: `/api/v1/payments/sandbox/callback?ref=${ref}`,
      params: { provider: "sandbox" },
    });
    expect(r.status).toBe(303);
    const p = await one<{ state: string; failure: string }>(
      pool(),
      `SELECT state,failure FROM payments WHERE purchase=$1`,
      [o.id],
    );
    expect(p).toEqual({ state: "unknown", failure: "amount_mismatch" });
    const ord = await one<{ state: string; attention: string }>(
      pool(),
      `SELECT state,attention FROM orders WHERE id=$1`,
      [o.id],
    );
    expect(ord).toEqual({ state: "awaiting_payment", attention: "payment_mismatch" });
  });

  it("treats a declined payment as failed and allows a new attempt", async () => {
    const g = await sitAt("9");
    const o = await placeOrder(g.token);
    const ref = await startPayment(g.token, o.id);
    await call(gateway.POST, {
      path: `/api/sandbox/gateway/${ref}`,
      params: { ref },
      body: { outcome: "failure" },
      idem: false,
    });
    await call(callback.GET, {
      path: `/api/v1/payments/sandbox/callback?ref=${ref}`,
      params: { provider: "sandbox" },
    });
    const p = await one<{ state: string }>(pool(), `SELECT state FROM payments WHERE provider_ref=$1`, [ref]);
    expect(p!.state).toBe("failed");
    const ref2 = await startPayment(g.token, o.id);
    expect(ref2).not.toBe(ref);
  });

  it("isolates orders between guests and tenants", async () => {
    const g1 = await sitAt("4");
    const o = await placeOrder(g1.token);
    const g2 = await sitAt("5");
    const other = await call(order.GET, {
      path: `/api/v1/orders/${o.id}`,
      params: { id: o.id },
      guest: g2.token,
    });
    expect(other.status).toBe(404);
    const foreign = await call(branchOrder.GET, {
      path: `/api/v1/branches/${b.id}/orders/${o.id}`,
      params: { branch: b.id, id: o.id },
      as: mahsa,
    });
    expect(foreign.status).toBe(404);
    const noPerm = await call(branchOrder.GET, {
      path: `/api/v1/branches/${b.id}/orders/${o.id}`,
      params: { branch: b.id, id: o.id },
      as: nima,
    });
    expect(noPerm.status).toBe(403);
    const own = await call(branchOrder.GET, {
      path: `/api/v1/branches/${b.id}/orders/${o.id}`,
      params: { branch: b.id, id: o.id },
      as: amir,
    });
    expect(own.status).toBe(200);
  });

  it("rejects an unpaid order transition into preparation", async () => {
    const g = await sitAt("6");
    const o = await placeOrder(g.token);
    const cur = await call(branchOrder.GET, {
      path: `/api/v1/branches/${b.id}/orders/${o.id}`,
      params: { branch: b.id, id: o.id },
      as: amir,
    });
    const rev = cur.body.rev ?? cur.body.order?.rev;
    const r = await call(transition.POST, {
      path: `/api/v1/branches/${b.id}/orders/${o.id}/transition`,
      params: { branch: b.id, id: o.id },
      as: amir,
      body: { to: "preparing" },
      ifMatch: rev,
    });
    expect(r.status).toBeGreaterThanOrEqual(400);
    expect(r.status).toBeLessThan(500);
  });

  it("invalidates guest sessions when the table code is rotated", async () => {
    const g = await sitAt("10");
    await q(pool(), `UPDATE cafe_tables SET code_gen=code_gen+1 WHERE id=$1`, [g.table]);
    const l = await latte();
    const r = await call(checkout.POST, {
      path: `/api/v1/checkout`,
      guest: g.token,
      body: {
        menu: l.menu,
        menuRev: l.rev,
        expectedTotal: l.price,
        lines: [{ variant: l.variant, qty: 1, modifiers: [] }],
      },
    });
    expect(r.status).toBe(401);
  });
});
