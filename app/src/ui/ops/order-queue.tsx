"use client";

import Link from "next/link";
import { useState } from "react";
import { Act, Refresher, Dialog } from "@/ui/client/kit";
import { WakeLock } from "@/ui/client/device";
import { useNow } from "@/ui/client/use-now";
import { ORDER_STATE_FA, PAYMENT_STATE_FA, toman } from "@/ui/format";

export type QueueOrder = {
  id: string;
  number: number;
  state: string;
  total: number;
  table: string | null;
  createdAt: string;
  paidAt: string | null;
  attention: string | null;
  rev: number;
  payment: string | null;
  refund: string | null;
  count: number;
  summary: string;
};

const NEXT: Record<string, [string, string] | undefined> = {
  new: ["accepted", "پذیرش سفارش"],
  accepted: ["preparing", "شروع آماده‌سازی"],
  preparing: ["ready", "آماده شد"],
  ready: ["served", "تحویل به مشتری"],
};

const TABS: [string, string][] = [
  ["all", "باز"],
  ["new", "جدید"],
  ["preparing", "در حال آماده‌سازی"],
  ["ready", "آماده"],
  ["awaiting", "در انتظار پرداخت"],
  ["history", "تحویل یا لغو"],
];

const ago = (iso: string, now: number | null) => {
  if (now === null) return "";
  const m = Math.max(0, Math.round((now - new Date(iso).getTime()) / 60000));
  return m < 1 ? "همین حالا" : `${new Intl.NumberFormat("fa-IR").format(m)} دقیقه پیش`;
};

export function OrderQueue({
  branch,
  tab,
  orders,
  detailBase,
  canCancel,
}: {
  branch: string;
  tab: string;
  orders: QueueOrder[];
  detailBase: string;
  canCancel: boolean;
}) {
  const now = useNow(30000);
  const [cancel, setCancel] = useState<QueueOrder | null>(null);
  const [reason, setReason] = useState("");
  return (
    <>
      <div className="between title">
        <div>
          <h1>صف سفارش‌ها</h1>
          <p className="row wrap">
            <Refresher ms={5000} /> <WakeLock />
          </p>
        </div>
      </div>
      <nav className="tabs" aria-label="وضعیت سفارش">
        {TABS.map(([k, t]) => (
          <Link
            key={k}
            className={`btn ${tab === k ? "on" : ""}`}
            aria-current={tab === k ? "page" : undefined}
            href={`?tab=${k}`}
          >
            {t}
          </Link>
        ))}
      </nav>
      {orders.length === 0 ? (
        <p className="empty">سفارشی در این بخش نیست.</p>
      ) : (
        <div className="qgrid mt">
          {orders.map((o) => {
            const nx = NEXT[o.state];
            return (
              <section
                key={o.id}
                className={`card pad stack-s ${o.state === "new" ? "qnew" : ""}`}
                aria-label={`سفارش ${o.number}`}
              >
                <div className="between">
                  <h2>
                    #{new Intl.NumberFormat("fa-IR").format(o.number)}{" "}
                    {o.table && (
                      <small>· میز {new Intl.NumberFormat("fa-IR").format(Number(o.table)) || o.table}</small>
                    )}
                  </h2>
                  <span className={`badge ${ORDER_STATE_FA[o.state]?.[1]}`}>
                    {ORDER_STATE_FA[o.state]?.[0]}
                  </span>
                </div>
                <p>{o.summary}</p>
                <small className="sub">
                  {new Intl.NumberFormat("fa-IR").format(o.count)} قلم · {toman(o.total)} ·{" "}
                  {ago(o.paidAt ?? o.createdAt, now)}
                </small>
                <div className="row wrap">
                  {o.payment && (
                    <span className={`badge ${PAYMENT_STATE_FA[o.payment]?.[1]}`}>
                      {PAYMENT_STATE_FA[o.payment]?.[0]}
                    </span>
                  )}
                  {o.refund && <span className="badge blue">استرداد: {o.refund}</span>}
                  {o.attention && <span className="badge rose">نیاز به بررسی</span>}
                </div>
                <div className="row wrap">
                  {nx && (
                    <Act
                      path={`/api/v1/branches/${branch}/orders/${o.id}/transition`}
                      body={{ to: nx[0] }}
                      opts={{ idem: true, rev: o.rev }}
                      className="btn primary"
                      done="وضعیت سفارش تغییر کرد"
                    >
                      {nx[1]}
                    </Act>
                  )}
                  <Link className="btn outline" href={`${detailBase}/${o.id}`}>
                    جزئیات
                  </Link>
                  {canCancel && (o.state === "new" || o.state === "accepted") && (
                    <button className="btn link" onClick={() => (setCancel(o), setReason(""))}>
                      لغو
                    </button>
                  )}
                </div>
              </section>
            );
          })}
        </div>
      )}
      <Dialog open={!!cancel} onClose={() => setCancel(null)} title="لغو سفارش">
        {cancel && (
          <>
            <p>با لغو سفارش پرداخت‌شده، استرداد ثبت می‌شود و تا ثبت مرجع درگاه باز می‌ماند.</p>
            <div className="field">
              <label htmlFor="creason">دلیل لغو</label>
              <input
                id="creason"
                className="input"
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                maxLength={300}
              />
            </div>
            <Act
              path={`/api/v1/branches/${branch}/orders/${cancel.id}/transition`}
              body={{ to: "cancelled", reason }}
              opts={{ idem: true, rev: cancel.rev }}
              className="btn danger"
              disabled={reason.trim().length < 3}
              done="سفارش لغو شد"
              then={() => location.reload()}
            >
              تأیید لغو
            </Act>
          </>
        )}
      </Dialog>
    </>
  );
}
