"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { formatToman } from "@/shared/money/amount";
import { faDigits } from "@/shared/time/persian";
import { cartCount, cartTotal, readCart, type Cart } from "@/ui/guest/cart";
import type { PublicMenu } from "@/ui/guest/menu-data";

export function useCart(slug: string) {
  const [cart, setCart] = useState<Cart | null>(null);
  useEffect(() => {
    const on = () => setCart(readCart(slug));
    on();
    window.addEventListener("sarv:cart", on);
    window.addEventListener("storage", on);
    return () => {
      window.removeEventListener("sarv:cart", on);
      window.removeEventListener("storage", on);
    };
  }, [slug]);
  return cart;
}

export function MenuView({ slug, menu, table }: { slug: string; menu: PublicMenu; table: string | null }) {
  const cart = useCart(slug);
  const active = menu.menus.filter((m) => m.active);
  const [mi, setMi] = useState(0);
  const m = active[mi] ?? menu.menus[0];
  const color = m?.theme?.color ?? menu.branch.theme?.color;
  return (
    <div style={color ? ({ ["--action" as string]: color } as React.CSSProperties) : undefined}>
      <header className="guest-head between">
        <div>
          <h1>{menu.branch.name}</h1>
          <small className="sub">
            {table ? `میز ${faDigits(table)}` : "مرور منو — برای سفارش، QR روی میز را اسکن کنید"}
          </small>
        </div>
      </header>
      {!menu.ordering ? (
        <p className="banner info">سفارش آنلاین در این شعبه فعال نیست؛ منو فقط برای مشاهده است.</p>
      ) : !menu.open ? (
        <p className="banner warn">
          اکنون خارج از ساعت پذیرش سفارش است.
          {menu.nextOpening &&
            ` شروع بعدی: ${new Intl.DateTimeFormat("fa-IR-u-ca-persian", { timeZone: menu.branch.zone, weekday: "long", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(new Date(menu.nextOpening))}`}
        </p>
      ) : null}
      {active.length > 1 && (
        <div className="tabs" role="tablist" aria-label="منوها">
          {active.map((x, i) => (
            <button
              key={x.id}
              role="tab"
              aria-selected={i === mi}
              className={`btn ${i === mi ? "on" : ""}`}
              onClick={() => setMi(i)}
            >
              {x.name}
            </button>
          ))}
        </div>
      )}
      {!m ? (
        <p className="empty">منوی فعالی برای این ساعت نیست.</p>
      ) : (
        <>
          <nav className="rail" aria-label="دسته‌ها">
            {m.categories
              .filter((c) => c.items.length)
              .map((c) => (
                <a key={c.id} className="btn" href={`#c-${c.id}`}>
                  {c.name}
                </a>
              ))}
          </nav>
          {m.categories
            .filter((c) => c.items.length)
            .map((c) => (
              <section
                key={c.id}
                id={`c-${c.id}`}
                aria-labelledby={`h-${c.id}`}
                className="mt"
                style={{ scrollMarginTop: 60 }}
              >
                <h2 id={`h-${c.id}`}>{c.name}</h2>
                <div className={c.layout === "grid" ? "grid2" : "stack-s"}>
                  {c.items.map((it) => {
                    const sold = it.state !== "available";
                    return (
                      <Link
                        key={it.id}
                        href={`/m/${slug}/item/${it.id}?menu=${m.id}`}
                        className="card itemcard"
                        aria-disabled={sold}
                        style={sold ? { opacity: 0.6 } : undefined}
                      >
                        <span className="stack-s">
                          <b>{it.name}</b>
                          {it.description && <small className="sub">{it.description}</small>}
                          <span>
                            {sold ? (
                              <span className="badge gray">ناموجود</span>
                            ) : (
                              formatToman(Math.min(...it.variants.map((v) => v.price)))
                            )}
                          </span>
                        </span>
                        {it.imageUrl ? (
                          <img className="thumb" src={it.imageUrl} alt="" loading="lazy" />
                        ) : (
                          <span className="thumb" aria-hidden="true">
                            ☕
                          </span>
                        )}
                      </Link>
                    );
                  })}
                </div>
              </section>
            ))}
        </>
      )}
      {cartCount(cart) > 0 && (
        <div className="cartbar">
          <div className="inner">
            <Link className="btn primary big block between" href={`/m/${slug}/cart`}>
              <span>مشاهدهٔ سبد ({faDigits(cartCount(cart))})</span>
              <span>{formatToman(cartTotal(cart))}</span>
            </Link>
          </div>
        </div>
      )}
    </div>
  );
}
