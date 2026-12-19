import Link from "next/link";
import { loadGuestOrder } from "@/ui/guest/track-data";
import { NoAccess } from "@/ui/guest/no-access";
import { Refresher } from "@/ui/client/kit";
import { faDigits, faTime } from "@/ui/format";
import { isUuid } from "@/shared/server/authorize";

export const metadata = { title: "پیگیری سفارش" };

const STEPS: [string, string][] = [
  ["new", "پرداخت تأیید شد و سفارش ثبت شد"],
  ["accepted", "کافه سفارش را پذیرفت"],
  ["preparing", "در حال آماده‌سازی"],
  ["ready", "آماده است"],
  ["served", "تحویل شد"],
];

export default async function Track({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const o = isUuid(id) ? await loadGuestOrder(id) : null;
  if (!o) return <NoAccess />;
  const idx = STEPS.findIndex(([s]) => s === o.state);
  const live = !["served", "cancelled"].includes(o.state);
  return (
    <div className="stack" style={{ paddingTop: 16 }}>
      <h1>سفارش #{faDigits(o.number)}</h1>
      <p className="sub">
        {o.branchName} · میز {faDigits(o.table ?? "—")} · {faTime(o.createdAt, o.zone)}
      </p>
      {o.state === "awaiting_payment" ? (
        <section className="card pad stack-s">
          <p className="banner warn">پرداخت این سفارش هنوز تأیید نشده است و به آشپزخانه ارسال نشده است.</p>
          <Link className="btn primary" href={`/track/${o.id}/payment`}>
            وضعیت پرداخت
          </Link>
        </section>
      ) : o.state === "cancelled" ? (
        <section className="card pad stack-s">
          <p className="banner err">سفارش لغو شد. {o.cancelReason}</p>
          {o.refund && (
            <p className="box blue">
              استرداد {o.refund.state === "confirmed" ? "انجام شد" : "در جریان است"}.
            </p>
          )}
        </section>
      ) : (
        <section className="card pad" aria-live="polite">
          <ol className="steps" style={{ padding: 0, margin: 0 }}>
            {STEPS.map(([s, t], i) => (
              <li key={s} className={i <= idx ? "done" : ""} aria-current={i === idx ? "step" : undefined}>
                <span className="ic">{i <= idx ? "✓" : faDigits(i + 1)}</span>
                {t}
              </li>
            ))}
          </ol>
        </section>
      )}
      {live && <Refresher ms={4000} />}
      {o.payment?.state === "paid" && (
        <Link className="btn outline" href={`/track/${o.id}/receipt`}>
          رسید دیجیتال
        </Link>
      )}
      <Link className="btn link" href={`/m/${o.slug}`}>
        سفارش دیگر
      </Link>
    </div>
  );
}
