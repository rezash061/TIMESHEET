"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { formatToman } from "@/shared/money/amount";
import { faDigits } from "@/shared/time/persian";
import { call, errorText, ApiError } from "@/ui/client/api";
import { cartTotal, readCart, writeCart, type Cart } from "@/ui/guest/cart";
import type { PublicMenu } from "@/ui/guest/menu-data";

/** Reprice the stored cart against the menu the server just served. */
function reprice(cart: Cart, menu: PublicMenu) {
  const m = menu.menus.find((x) => x.id === cart.menu);
  const issues: string[] = [];
  if (!m)
    return { cart: { ...cart, lines: [] }, issues: ["منوی این سبد دیگر فعال نیست؛ دوباره انتخاب کنید."] };
  const items = m.categories.flatMap((c) => c.items);
  const lines = cart.lines.flatMap((l) => {
    const it = items.find((i) => i.variants.some((v) => v.id === l.variant));
    const v = it?.variants.find((x) => x.id === l.variant);
    if (!it || !v) return (issues.push(`${l.name} دیگر در منو نیست و حذف شد.`), []);
    if (it.state !== "available") return (issues.push(`${l.name} ناموجود شد و حذف شد.`), []);
    const mods = it.groups.flatMap((g) => g.modifiers).filter((x) => l.modifiers.includes(x.id));
    if (mods.length !== l.modifiers.length || mods.some((x) => !x.available))
      return (issues.push(`یکی از گزینه‌های ${l.name} ناموجود شد؛ دوباره انتخاب کنید.`), []);
    const unit = v.price + mods.reduce((s, x) => s + x.price, 0);
    if (unit !== l.unit)
      issues.push(`قیمت ${l.name} از ${formatToman(l.unit)} به ${formatToman(unit)} تغییر کرد.`);
    return [{ ...l, unit }];
  });
  return { cart: { ...cart, menuRev: m.rev, lines }, issues };
}

export function CartView({ slug, menu, hasTable }: { slug: string; menu: PublicMenu; hasTable: boolean }) {
  const [cart, setCart] = useState<Cart | null>(null);
  const [issues, setIssues] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const idem = useRef<string | null>(null);
  useEffect(() => {
    const c = readCart(slug);
    if (!c) return;
    const r = reprice(c, menu);
    setCart(r.cart);
    setIssues(r.issues);
    writeCart(slug, r.cart);
  }, [slug, menu]);
  const update = (c: Cart) => {
    setCart(c);
    writeCart(slug, c);
    idem.current = null;
  };
  if (!cart || !cart.lines.length)
    return (
      <div className="stack" style={{ paddingTop: 24 }}>
        <h1>سبد سفارش</h1>
        {issues.map((i) => (
          <p key={i} className="banner warn">
            {i}
          </p>
        ))}
        <p className="empty">سبد خالی است.</p>
        <Link className="btn primary" href={`/m/${slug}`}>
          بازگشت به منو
        </Link>
      </div>
    );
  const total = cartTotal(cart);
  async function submit() {
    setBusy(true);
    setErr(null);
    idem.current ??= crypto.randomUUID();
    try {
      const o = await call<{ id: string }>(
        "POST",
        "/api/v1/checkout",
        {
          menu: cart!.menu,
          menuRev: cart!.menuRev,
          expectedTotal: total,
          lines: cart!.lines.map((l) => ({
            variant: l.variant,
            modifiers: l.modifiers,
            qty: l.qty,
            note: l.note,
          })),
        },
        { idem: idem.current },
      );
      const p = await call<{ redirect: string }>("POST", `/api/v1/orders/${o.id}/pay`, undefined, {
        idem: true,
      });
      writeCart(slug, null);
      location.assign(p.redirect);
    } catch (e) {
      idem.current = null;
      if (
        e instanceof ApiError &&
        (e.code === "PRICE_CHANGED" ||
          (e.code === "CONFLICT" && (e.detail as { problems?: unknown })?.problems))
      ) {
        setErr("منو یا قیمت تغییر کرده است. سبد با قیمت‌های تازه به‌روز شد؛ دوباره بررسی و تأیید کنید.");
        location.reload();
      } else setErr(errorText(e));
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="stack" style={{ paddingTop: 16 }}>
      <Link className="btn link" href={`/m/${slug}`}>
        ← ادامهٔ انتخاب
      </Link>
      <h1>مرور سفارش</h1>
      {issues.map((i) => (
        <p key={i} className="banner warn" role="alert">
          {i}
        </p>
      ))}
      <section className="card">
        {cart.lines.map((l, i) => (
          <div key={l.key} className="between task pad">
            <span>
              <b>{l.name}</b> · {l.variantName}
              {l.modNames.length > 0 && (
                <>
                  <br />
                  <small className="sub">{l.modNames.join("، ")}</small>
                </>
              )}
              {l.note && (
                <>
                  <br />
                  <small>یادداشت: {l.note}</small>
                </>
              )}
              <br />
              <small>{formatToman(l.unit * l.qty)}</small>
            </span>
            <span className="row">
              <button
                className="btn outline"
                aria-label={`کم کردن ${l.name}`}
                onClick={() =>
                  update({
                    ...cart,
                    lines:
                      l.qty > 1
                        ? cart.lines.map((x, j) => (j === i ? { ...x, qty: x.qty - 1 } : x))
                        : cart.lines.filter((_, j) => j !== i),
                  })
                }
              >
                −
              </button>
              <b>{faDigits(l.qty)}</b>
              <button
                className="btn outline"
                aria-label={`افزودن ${l.name}`}
                onClick={() =>
                  update({
                    ...cart,
                    lines: cart.lines.map((x, j) => (j === i ? { ...x, qty: Math.min(50, x.qty + 1) } : x)),
                  })
                }
              >
                ＋
              </button>
            </span>
          </div>
        ))}
        <div className="between pad">
          <b>جمع کل</b>
          <b>{formatToman(total)}</b>
        </div>
      </section>
      {!hasTable && <p className="banner warn">برای ثبت سفارش، QR روی میز را اسکن کنید.</p>}
      {!menu.accepting && <p className="banner warn">اکنون سفارش پذیرفته نمی‌شود.</p>}
      {err && (
        <p className="banner err" role="alert">
          {err}
        </p>
      )}
      <p className="sub">
        مبلغ نهایی را سرور دوباره محاسبه می‌کند. سفارش تنها پس از تأیید پرداخت توسط درگاه به آشپزخانه می‌رود.
      </p>
      <div className="cartbar">
        <div className="inner">
          <button
            className="btn primary big block between"
            disabled={busy || !hasTable || !menu.accepting}
            onClick={submit}
          >
            <span>
              {busy && <span className="spin" aria-hidden="true" />}
              ثبت و پرداخت
            </span>
            <span>{formatToman(total)}</span>
          </button>
        </div>
      </div>
    </div>
  );
}
