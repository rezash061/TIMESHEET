"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { formatToman } from "@/shared/money/amount";
import { faDigits } from "@/shared/time/persian";
import { readCart, writeCart } from "@/ui/guest/cart";
import type { GItem } from "@/ui/guest/menu-data";
import { toast } from "@/ui/client/api";

export function ItemSheet({
  slug,
  menu,
  item,
  accepting,
}: {
  slug: string;
  menu: { id: string; rev: number; active: boolean };
  item: GItem;
  accepting: boolean;
}) {
  const router = useRouter();
  const [variant, setVariant] = useState(item.variants[0]?.id);
  const [mods, setMods] = useState<string[]>([]);
  const [qty, setQty] = useState(1);
  const [note, setNote] = useState("");
  const v = item.variants.find((x) => x.id === variant)!;
  const chosen = item.groups.flatMap((g) => g.modifiers.filter((m) => mods.includes(m.id)));
  const unit = v.price + chosen.reduce((s, m) => s + m.price, 0);
  const problems = item.groups
    .map((g) => {
      const n = g.modifiers.filter((m) => mods.includes(m.id)).length;
      return n < g.min
        ? `از «${g.name}» دست‌کم ${faDigits(g.min)} گزینه انتخاب کنید`
        : n > g.max
          ? `از «${g.name}» حداکثر ${faDigits(g.max)} گزینه`
          : null;
    })
    .filter(Boolean) as string[];
  const sold = item.state !== "available";
  const toggle = (gid: string, mid: string) => {
    const g = item.groups.find((x) => x.id === gid)!;
    const inGroup = g.modifiers.map((m) => m.id);
    if (mods.includes(mid)) return setMods(mods.filter((x) => x !== mid));
    if (g.max === 1) return setMods([...mods.filter((x) => !inGroup.includes(x)), mid]);
    if (mods.filter((x) => inGroup.includes(x)).length >= g.max) return;
    setMods([...mods, mid]);
  };
  return (
    <div className="stack" style={{ paddingTop: 16 }}>
      <Link className="btn link" href={`/m/${slug}`}>
        ← بازگشت به منو
      </Link>
      {item.imageUrl && (
        <img
          src={item.imageUrl}
          alt=""
          style={{ width: "100%", maxHeight: 280, objectFit: "cover", borderRadius: 18 }}
        />
      )}
      <h1>{item.name}</h1>
      {item.description && <p>{item.description}</p>}
      {item.allergens.length > 0 && <p className="sub">حساسیت‌زا: {item.allergens.join("، ")}</p>}
      {item.variants.length > 1 && (
        <fieldset>
          <legend>اندازه</legend>
          {item.variants.map((x) => (
            <label key={x.id} className={`candidate ${variant === x.id ? "sel" : ""}`}>
              <input
                type="radio"
                name="variant"
                checked={variant === x.id}
                onChange={() => setVariant(x.id)}
              />
              <span className="grow">{x.name}</span>
              <span>{formatToman(x.price)}</span>
            </label>
          ))}
        </fieldset>
      )}
      {item.groups.map((g) => (
        <fieldset key={g.id}>
          <legend>
            {g.name}{" "}
            <small className="sub">
              {g.min > 0
                ? `الزامی، ${g.max === 1 ? "یک گزینه" : `تا ${faDigits(g.max)} گزینه`}`
                : `اختیاری، تا ${faDigits(g.max)} گزینه`}
            </small>
          </legend>
          {g.modifiers.map((m) => (
            <label
              key={m.id}
              className={`candidate ${mods.includes(m.id) ? "sel" : ""}`}
              style={!m.available ? { opacity: 0.5 } : undefined}
            >
              <input
                type={g.max === 1 ? "radio" : "checkbox"}
                name={g.id}
                disabled={!m.available}
                checked={mods.includes(m.id)}
                onChange={() => toggle(g.id, m.id)}
              />
              <span className="grow">
                {m.name}
                {!m.available && " (ناموجود)"}
              </span>
              {m.price > 0 && <span>+{formatToman(m.price)}</span>}
            </label>
          ))}
        </fieldset>
      ))}
      <div className="field">
        <label htmlFor="note">یادداشت برای آشپزخانه</label>
        <input
          id="note"
          className="input"
          maxLength={200}
          value={note}
          onChange={(e) => setNote(e.target.value)}
        />
      </div>
      <div className="row" style={{ justifyContent: "center" }}>
        <button className="btn outline" aria-label="کم کردن" onClick={() => setQty(Math.max(1, qty - 1))}>
          −
        </button>
        <b aria-live="polite" aria-label={`تعداد ${qty}`}>
          {faDigits(qty)}
        </b>
        <button className="btn outline" aria-label="افزودن" onClick={() => setQty(Math.min(50, qty + 1))}>
          ＋
        </button>
      </div>
      {problems.map((p) => (
        <p key={p} className="banner warn">
          {p}
        </p>
      ))}
      <div className="cartbar">
        <div className="inner">
          <button
            className="btn primary big block between"
            disabled={sold || problems.length > 0 || !accepting || !menu.active}
            onClick={() => {
              const c = readCart(slug);
              const base = c && c.menu === menu.id ? c : { menu: menu.id, menuRev: menu.rev, lines: [] };
              if (c && c.menu !== menu.id && c.lines.length) toast("سبد قبلی از منوی دیگری بود و پاک شد");
              const key = `${variant}|${[...mods].sort().join(",")}|${note.trim()}`;
              const ex = base.lines.find((l) => l.key === key);
              if (ex) ex.qty = Math.min(50, ex.qty + qty);
              else
                base.lines.push({
                  key,
                  item: item.id,
                  variant: v.id,
                  modifiers: mods,
                  qty,
                  note: note.trim() || undefined,
                  name: item.name,
                  variantName: v.name,
                  modNames: chosen.map((m) => m.name),
                  unit,
                });
              base.menuRev = menu.rev;
              writeCart(slug, base);
              router.push(`/m/${slug}`);
            }}
          >
            <span>{sold ? "ناموجود" : !accepting ? "سفارش‌گیری فعال نیست" : "افزودن به سبد"}</span>
            <span>{formatToman(unit * qty)}</span>
          </button>
        </div>
      </div>
    </div>
  );
}
