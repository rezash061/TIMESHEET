"use client";

import Link from "next/link";
import { useState } from "react";
import { call, errorText, toast, ApiError } from "@/ui/client/api";
import { Act } from "@/ui/client/kit";
import { formatToman } from "@/shared/money/amount";
import { WEEKDAYS } from "@/shared/time/persian";

type Mod = { id: string; name: string; price: number; position: number; available: boolean };
type Group = { id: string; name: string; min: number; max: number; position: number; modifiers: Mod[] };
type Variant = { id: string; name: string; price: number; position: number };
type Item = {
  id: string;
  name: string;
  description: string;
  imageUrl: string | null;
  tags: string[];
  allergens: string[];
  position: number;
  state: "available" | "soldout" | "hidden";
  station: string;
  variants: Variant[];
  groups: Group[];
};
type Category = {
  id: string;
  name: string;
  position: number;
  layout: "list" | "grid";
  parent: string | null;
  items: Item[];
};
export type Tree = {
  name: string;
  windows: { weekday: number; start: number; end: number }[];
  theme: { color?: string; cover?: string };
  categories: Category[];
};

const uid = () => crypto.randomUUID();
const toToman = (irr: number) => String(Math.round(irr / 10));
const fromToman = (s: string) => Math.max(0, Math.round(Number(s.replace(/[^\d]/g, "") || 0) * 10));

export function MenuEditor({
  branch,
  initial,
}: {
  branch: string;
  initial: Tree & { id: string; state: string; rev: number; version: number };
}) {
  const ro = initial.state !== "draft";
  const [tree, setTree] = useState<Tree>({
    name: initial.name,
    windows: initial.windows ?? [],
    theme: initial.theme ?? {},
    categories: initial.categories,
  });
  const [rev, setRev] = useState(initial.rev);
  const [dirty, setDirty] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [cat, setCat] = useState(initial.categories[0]?.id ?? null);
  const [open, setOpen] = useState<string | null>(null);
  const upd = (fn: (t: Tree) => Tree) => {
    setTree(fn(structuredClone(tree)));
    setDirty(true);
  };
  const updItem = (cid: string, iid: string, fn: (i: Item) => void) =>
    upd((t) => {
      const i = t.categories.find((c) => c.id === cid)!.items.find((x) => x.id === iid)!;
      fn(i);
      return t;
    });
  async function save() {
    setBusy(true);
    setErr(null);
    try {
      const r = await call<{ rev: number }>("PUT", `/api/v1/branches/${branch}/menus/${initial.id}`, tree, {
        idem: true,
        rev,
      });
      setRev(r.rev);
      setDirty(false);
      toast("منو ذخیره شد");
      return r.rev;
    } catch (e) {
      setErr(
        e instanceof ApiError && e.code === "STALE_REVISION"
          ? "منو در جای دیگری تغییر کرده است. صفحه را تازه کنید."
          : errorText(e),
      );
      return null;
    } finally {
      setBusy(false);
    }
  }
  const current = tree.categories.find((c) => c.id === cat);
  return (
    <>
      <div className="between title">
        <div>
          <Link className="btn link" href={`/manage/${branch}/menus`}>
            ← منوها
          </Link>
          <h1>{ro ? tree.name : "ویرایش منو"}</h1>
          <p>
            نسخهٔ {new Intl.NumberFormat("fa-IR").format(initial.version)} ·{" "}
            {ro ? "منتشرشده؛ فقط خواندنی" : dirty ? "تغییرات ذخیره نشده" : "ذخیره‌شده"}
          </p>
        </div>
        {!ro && (
          <div className="row wrap">
            <button className="btn outline" disabled={busy || !dirty} onClick={save}>
              {busy && <span className="spin" aria-hidden="true" />}
              ذخیره
            </button>
            <PublishMenu branch={branch} id={initial.id} rev={rev} beforePublish={dirty ? save : undefined} />
          </div>
        )}
      </div>
      {err && (
        <p className="banner err" role="alert">
          {err}
        </p>
      )}
      <div className="cols">
        <div className="stack">
          {!ro && (
            <section className="card pad stack">
              <div className="grid2">
                <div className="field">
                  <label htmlFor="mname">نام منو</label>
                  <input
                    id="mname"
                    className="input"
                    value={tree.name}
                    onChange={(e) => upd((t) => ({ ...t, name: e.target.value }))}
                  />
                </div>
                <div className="field">
                  <label htmlFor="mcolor">رنگ منو</label>
                  <input
                    id="mcolor"
                    type="color"
                    className="input"
                    value={tree.theme.color ?? "#11563f"}
                    onChange={(e) => upd((t) => ({ ...t, theme: { ...t.theme, color: e.target.value } }))}
                  />
                </div>
              </div>
              <fieldset>
                <legend>زمان‌بندی نمایش (خالی = همیشه هنگام پذیرش سفارش)</legend>
                {tree.windows.map((w, i) => (
                  <div className="row" key={i}>
                    <select
                      aria-label="روز"
                      className="input"
                      value={w.weekday}
                      onChange={(e) => upd((t) => ((t.windows[i].weekday = Number(e.target.value)), t))}
                    >
                      {WEEKDAYS.map((d, k) => (
                        <option key={d} value={k}>
                          {d}
                        </option>
                      ))}
                    </select>
                    <input
                      aria-label="از ساعت"
                      type="time"
                      className="input"
                      value={hm(w.start)}
                      onChange={(e) => upd((t) => ((t.windows[i].start = mins(e.target.value)), t))}
                    />
                    <input
                      aria-label="تا ساعت"
                      type="time"
                      className="input"
                      value={hm(w.end)}
                      onChange={(e) => upd((t) => ((t.windows[i].end = mins(e.target.value) || 1440), t))}
                    />
                    <button
                      className="btn link"
                      aria-label="حذف بازه"
                      onClick={() => upd((t) => ((t.windows = t.windows.filter((_, k) => k !== i)), t))}
                    >
                      ✕
                    </button>
                  </div>
                ))}
                <button
                  className="btn link"
                  onClick={() =>
                    upd((t) => ((t.windows = [...t.windows, { weekday: 0, start: 480, end: 1380 }]), t))
                  }
                >
                  ＋ بازهٔ نمایش
                </button>
              </fieldset>
            </section>
          )}
          <section className="card">
            <div className="toolbar">
              <div className="tabs" role="tablist" aria-label="دسته‌ها">
                {tree.categories.map((c) => (
                  <button
                    key={c.id}
                    role="tab"
                    aria-selected={cat === c.id}
                    className={`btn ${cat === c.id ? "on" : ""}`}
                    onClick={() => setCat(c.id)}
                  >
                    {c.parent ? "↳ " : ""}
                    {c.name}
                  </button>
                ))}
                {!ro && (
                  <button
                    className="btn"
                    onClick={() => {
                      const id = uid();
                      upd(
                        (t) => (
                          (t.categories = [
                            ...t.categories,
                            {
                              id,
                              name: "دستهٔ تازه",
                              position: t.categories.length,
                              layout: "list",
                              parent: null,
                              items: [],
                            },
                          ]),
                          t
                        ),
                      );
                      setCat(id);
                    }}
                  >
                    ＋ دسته
                  </button>
                )}
              </div>
            </div>
            {current && (
              <div className="pad stack">
                {!ro && (
                  <div className="grid3">
                    <div className="field">
                      <label htmlFor="cname">نام دسته</label>
                      <input
                        id="cname"
                        className="input"
                        value={current.name}
                        onChange={(e) =>
                          upd(
                            (t) => (
                              (t.categories.find((c) => c.id === current.id)!.name = e.target.value),
                              t
                            ),
                          )
                        }
                      />
                    </div>
                    <div className="field">
                      <label htmlFor="cparent">زیرمجموعهٔ</label>
                      <select
                        id="cparent"
                        className="input"
                        value={current.parent ?? ""}
                        onChange={(e) =>
                          upd(
                            (t) => (
                              (t.categories.find((c) => c.id === current.id)!.parent =
                                e.target.value || null),
                              t
                            ),
                          )
                        }
                      >
                        <option value="">— سطح اول —</option>
                        {tree.categories
                          .filter((c) => c.id !== current.id && !c.parent)
                          .map((c) => (
                            <option key={c.id} value={c.id}>
                              {c.name}
                            </option>
                          ))}
                      </select>
                    </div>
                    <div className="field">
                      <label htmlFor="clayout">چیدمان</label>
                      <select
                        id="clayout"
                        className="input"
                        value={current.layout}
                        onChange={(e) =>
                          upd(
                            (t) => (
                              (t.categories.find((c) => c.id === current.id)!.layout = e.target.value as
                                "list" | "grid"),
                              t
                            ),
                          )
                        }
                      >
                        <option value="list">فهرست</option>
                        <option value="grid">شبکه</option>
                      </select>
                    </div>
                  </div>
                )}
                {current.items.map((it) => (
                  <ItemEditor
                    key={it.id}
                    branch={branch}
                    item={it}
                    ro={ro}
                    open={open === it.id}
                    toggle={() => setOpen(open === it.id ? null : it.id)}
                    change={(fn) => updItem(current.id, it.id, fn)}
                    remove={() =>
                      upd(
                        (t) => (
                          (t.categories.find((c) => c.id === current.id)!.items = current.items.filter(
                            (x) => x.id !== it.id,
                          )),
                          t
                        ),
                      )
                    }
                  />
                ))}
                {current.items.length === 0 && <p className="sub">این دسته آیتمی ندارد.</p>}
                {!ro && (
                  <div className="row wrap">
                    <button
                      className="btn outline"
                      onClick={() => {
                        const id = uid();
                        upd((t) => {
                          t.categories
                            .find((c) => c.id === current.id)!
                            .items.push({
                              id,
                              name: "آیتم تازه",
                              description: "",
                              imageUrl: null,
                              tags: [],
                              allergens: [],
                              position: current.items.length,
                              state: "available",
                              station: "bar",
                              variants: [{ id: uid(), name: "معمولی", price: 1000000, position: 0 }],
                              groups: [],
                            });
                          return t;
                        });
                        setOpen(id);
                      }}
                    >
                      ＋ آیتم
                    </button>
                    {current.items.length === 0 && (
                      <button
                        className="btn link"
                        onClick={() =>
                          upd(
                            (t) => (
                              (t.categories = t.categories
                                .filter((c) => c.id !== current.id)
                                .map((c) => (c.parent === current.id ? { ...c, parent: null } : c))),
                              t
                            ),
                          )
                        }
                      >
                        حذف دسته
                      </button>
                    )}
                  </div>
                )}
              </div>
            )}
          </section>
        </div>
        <PhonePreview tree={tree} />
      </div>
    </>
  );
}

function ItemEditor({
  branch,
  item,
  ro,
  open,
  toggle,
  change,
  remove,
}: {
  branch: string;
  item: Item;
  ro: boolean;
  open: boolean;
  toggle: () => void;
  change: (fn: (i: Item) => void) => void;
  remove: () => void;
}) {
  const [uploading, setUploading] = useState(false);
  return (
    <div className="box gray stack-s">
      <button className="between btn link" onClick={toggle} aria-expanded={open} style={{ width: "100%" }}>
        <span>
          <b>{item.name}</b>{" "}
          <small className="sub">{item.variants.map((v) => formatToman(v.price)).join(" / ")}</small>
        </span>
        <span
          className={`badge ${item.state === "available" ? "green" : item.state === "soldout" ? "orange" : "gray"}`}
        >
          {item.state === "available" ? "موجود" : item.state === "soldout" ? "ناموجود" : "پنهان"}
        </span>
      </button>
      {open && (
        <fieldset disabled={ro} className="stack-s">
          <div className="grid2">
            <div className="field">
              <label>نام آیتم</label>
              <input
                className="input"
                value={item.name}
                onChange={(e) => change((i) => (i.name = e.target.value))}
              />
            </div>
            <div className="field">
              <label>ایستگاه آماده‌سازی</label>
              <select
                className="input"
                value={item.station}
                onChange={(e) => change((i) => (i.station = e.target.value))}
              >
                <option value="bar">بار</option>
                <option value="kitchen">آشپزخانه</option>
              </select>
            </div>
          </div>
          <div className="field">
            <label>توضیح</label>
            <textarea
              className="input"
              value={item.description}
              maxLength={500}
              onChange={(e) => change((i) => (i.description = e.target.value))}
            />
          </div>
          <div className="row wrap">
            {item.imageUrl && (
              <img
                src={item.imageUrl}
                alt=""
                width={64}
                height={64}
                style={{ borderRadius: 10, objectFit: "cover" }}
              />
            )}
            <label className="btn outline">
              {uploading && <span className="spin" aria-hidden="true" />}
              عکس با دوربین یا فایل
              <input
                type="file"
                accept="image/jpeg,image/png"
                capture="environment"
                className="sr-only"
                onChange={async (e) => {
                  const f = e.target.files?.[0];
                  if (!f) return;
                  setUploading(true);
                  try {
                    const fd = new FormData();
                    fd.set("file", f);
                    const csrf = /(?:^|;\s*)sarv_csrf=([^;]+)/.exec(document.cookie)?.[1] ?? "";
                    const r = await fetch(`/api/v1/branches/${branch}/menu-images`, {
                      method: "POST",
                      body: fd,
                      headers: { "x-csrf-token": decodeURIComponent(csrf) },
                    });
                    const j = await r.json();
                    if (!r.ok) throw new Error(j?.error?.message ?? "بارگذاری ناموفق بود");
                    change((i) => (i.imageUrl = j.url));
                    toast("عکس بارگذاری شد؛ اطلاعات مکان و دوربین حذف شد");
                  } catch (x) {
                    toast((x as Error).message, "err");
                  } finally {
                    setUploading(false);
                  }
                }}
              />
            </label>
            {item.imageUrl && (
              <button className="btn link" onClick={() => change((i) => (i.imageUrl = null))}>
                حذف عکس
              </button>
            )}
          </div>
          <div className="grid2">
            <div className="field">
              <label>برچسب‌ها (با ویرگول)</label>
              <input
                className="input"
                value={item.tags.join("، ")}
                onChange={(e) => change((i) => (i.tags = split(e.target.value)))}
              />
            </div>
            <div className="field">
              <label>حساسیت‌زاها (با ویرگول)</label>
              <input
                className="input"
                value={item.allergens.join("، ")}
                onChange={(e) => change((i) => (i.allergens = split(e.target.value)))}
              />
            </div>
          </div>
          <b>اندازه و قیمت (تومان)</b>
          {item.variants.map((v, k) => (
            <div className="row" key={v.id}>
              <input
                aria-label="نام اندازه"
                className="input"
                value={v.name}
                onChange={(e) => change((i) => (i.variants[k].name = e.target.value))}
              />
              <input
                aria-label="قیمت به تومان"
                className="input"
                inputMode="numeric"
                dir="ltr"
                value={toToman(v.price)}
                onChange={(e) => change((i) => (i.variants[k].price = fromToman(e.target.value)))}
              />
              {item.variants.length > 1 && (
                <button
                  className="btn link"
                  aria-label="حذف اندازه"
                  onClick={() => change((i) => (i.variants = i.variants.filter((_, j) => j !== k)))}
                >
                  ✕
                </button>
              )}
            </div>
          ))}
          <button
            className="btn link"
            onClick={() =>
              change((i) =>
                i.variants.push({
                  id: uid(),
                  name: "بزرگ",
                  price: item.variants[0]?.price ?? 0,
                  position: i.variants.length,
                }),
              )
            }
          >
            ＋ اندازه
          </button>
          <b>گروه‌های انتخاب</b>
          {item.groups.map((g, k) => (
            <div key={g.id} className="box stack-s" style={{ background: "#fff" }}>
              <div className="row wrap">
                <input
                  aria-label="نام گروه"
                  className="input"
                  value={g.name}
                  onChange={(e) => change((i) => (i.groups[k].name = e.target.value))}
                />
                <label className="row">
                  حداقل
                  <input
                    type="number"
                    min={0}
                    max={20}
                    className="input"
                    style={{ width: 70 }}
                    value={g.min}
                    onChange={(e) => change((i) => (i.groups[k].min = Number(e.target.value)))}
                  />
                </label>
                <label className="row">
                  حداکثر
                  <input
                    type="number"
                    min={1}
                    max={20}
                    className="input"
                    style={{ width: 70 }}
                    value={g.max}
                    onChange={(e) => change((i) => (i.groups[k].max = Number(e.target.value)))}
                  />
                </label>
                <button
                  className="btn link"
                  onClick={() => change((i) => (i.groups = i.groups.filter((_, j) => j !== k)))}
                >
                  حذف گروه
                </button>
              </div>
              {g.modifiers.map((m, j) => (
                <div className="row" key={m.id}>
                  <input
                    aria-label="نام گزینه"
                    className="input"
                    value={m.name}
                    onChange={(e) => change((i) => (i.groups[k].modifiers[j].name = e.target.value))}
                  />
                  <input
                    aria-label="قیمت افزوده به تومان"
                    className="input"
                    inputMode="numeric"
                    dir="ltr"
                    value={toToman(m.price)}
                    onChange={(e) =>
                      change((i) => (i.groups[k].modifiers[j].price = fromToman(e.target.value)))
                    }
                  />
                  <label className="check">
                    <input
                      type="checkbox"
                      checked={m.available}
                      onChange={(e) => change((i) => (i.groups[k].modifiers[j].available = e.target.checked))}
                    />{" "}
                    موجود
                  </label>
                  <button
                    className="btn link"
                    aria-label="حذف گزینه"
                    onClick={() =>
                      change((i) => (i.groups[k].modifiers = i.groups[k].modifiers.filter((_, x) => x !== j)))
                    }
                  >
                    ✕
                  </button>
                </div>
              ))}
              <button
                className="btn link"
                onClick={() =>
                  change((i) =>
                    i.groups[k].modifiers.push({
                      id: uid(),
                      name: "گزینهٔ تازه",
                      price: 0,
                      position: g.modifiers.length,
                      available: true,
                    }),
                  )
                }
              >
                ＋ گزینه
              </button>
            </div>
          ))}
          <button
            className="btn link"
            onClick={() =>
              change((i) =>
                i.groups.push({
                  id: uid(),
                  name: "انتخاب",
                  min: 0,
                  max: 1,
                  position: i.groups.length,
                  modifiers: [],
                }),
              )
            }
          >
            ＋ گروه انتخاب
          </button>
          <div className="row wrap">
            <select
              aria-label="وضعیت"
              className="input"
              value={item.state}
              onChange={(e) => change((i) => (i.state = e.target.value as Item["state"]))}
              style={{ width: "auto" }}
            >
              <option value="available">موجود</option>
              <option value="soldout">ناموجود</option>
              <option value="hidden">پنهان</option>
            </select>
            <button className="btn danger" onClick={remove}>
              حذف آیتم
            </button>
          </div>
        </fieldset>
      )}
    </div>
  );
}

function PhonePreview({ tree }: { tree: Tree }) {
  return (
    <aside aria-label="پیش‌نمایش منوی مشتری" className="desktop-only">
      <div className="phone" style={{ ["--action" as string]: tree.theme.color ?? "#11563f" }}>
        <div className="phone-screen">
          <b style={{ color: "var(--action)" }}>{tree.name}</b>
          {tree.categories
            .filter((c) => c.items.some((i) => i.state !== "hidden"))
            .map((c) => (
              <div key={c.id}>
                <h3 className="mt">{c.name}</h3>
                {c.items
                  .filter((i) => i.state !== "hidden")
                  .map((i) => (
                    <div
                      key={i.id}
                      className="itemcard"
                      style={{ opacity: i.state === "soldout" ? 0.55 : 1 }}
                    >
                      {i.imageUrl ? (
                        <img className="thumb" src={i.imageUrl} alt="" />
                      ) : (
                        <span className="thumb" />
                      )}
                      <span className="grow">
                        <b>{i.name}</b>
                        <br />
                        <small>
                          {i.state === "soldout"
                            ? "ناموجود"
                            : formatToman(Math.min(...i.variants.map((v) => v.price)))}
                        </small>
                      </span>
                    </div>
                  ))}
              </div>
            ))}
        </div>
      </div>
    </aside>
  );
}

function PublishMenu({
  branch,
  id,
  rev,
  beforePublish,
}: {
  branch: string;
  id: string;
  rev: number;
  beforePublish?: () => Promise<number | null>;
}) {
  const [r, setR] = useState(rev);
  return (
    <Act
      path={`/api/v1/branches/${branch}/menus/${id}/publish`}
      opts={{ idem: true, rev: r }}
      className="btn primary"
      confirm={
        beforePublish
          ? "تغییرات ذخیره نشده‌اند. ابتدا «ذخیره» را بزنید و سپس منتشر کنید."
          : "این نسخه منتشر شود؟ نسخهٔ منتشرشدهٔ هم‌نام بایگانی می‌شود و سفارش‌های باز با نسخهٔ قبلی تکمیل می‌شوند."
      }
      done="منو منتشر شد"
      disabled={!!beforePublish}
      then={() => {
        setR(r + 1);
        location.reload();
      }}
    >
      انتشار منو
    </Act>
  );
}

const split = (s: string) =>
  s
    .split(/[،,]/)
    .map((x) => x.trim())
    .filter(Boolean)
    .slice(0, 10);
const hm = (m: number) =>
  `${String(Math.floor((m % 1440) / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
const mins = (s: string) => {
  const [h, m] = s.split(":").map(Number);
  return h * 60 + m;
};
