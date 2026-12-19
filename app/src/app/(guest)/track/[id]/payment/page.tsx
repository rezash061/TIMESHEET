import Link from "next/link";
import { loadGuestOrder } from "@/ui/guest/track-data";
import { NoAccess } from "@/ui/guest/no-access";
import { Refresher } from "@/ui/client/kit";
import { faDigits, toman } from "@/ui/format";
import { isUuid } from "@/shared/server/authorize";
import { RetryPay } from "./retry";

export const metadata = { title: "بررسی پرداخت" };

export default async function PaymentPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const o = isUuid(id) ? await loadGuestOrder(id) : null;
  if (!o) return <NoAccess />;
  const st = o.payment?.state ?? "none";
  return (
    <div className="stack" style={{ paddingTop: 24 }}>
      <h1>پرداخت سفارش #{faDigits(o.number)}</h1>
      <section className="card pad stack" aria-live="polite">
        <div className="between">
          <span>مبلغ</span>
          <b>{toman(o.total)}</b>
        </div>
        {st === "paid" ? (
          <>
            <p className="banner ok">پرداخت با استعلام از درگاه تأیید شد. سفارش به کافه ارسال شد.</p>
            {o.payment?.reference && (
              <small>
                مرجع: <bdi dir="ltr">{o.payment.reference}</bdi>
              </small>
            )}
            <Link className="btn primary big block" href={`/track/${o.id}`}>
              پیگیری سفارش
            </Link>
          </>
        ) : st === "pending" || st === "unknown" ? (
          <>
            <p className="banner info">
              <span className="spin" aria-hidden="true" /> در حال بررسی نتیجه با درگاه… تا روشن شدن نتیجه
              دوباره پرداخت نکنید؛ اگر مبلغی کم شده باشد، بدون اقدام شما تعیین تکلیف می‌شود.
            </p>
            <Refresher ms={3000} />
          </>
        ) : (
          <>
            <p className="banner err">
              {st === "failed"
                ? "پرداخت انجام نشد و مبلغی برداشت نشد."
                : st === "expired"
                  ? "مهلت پرداخت تمام شد."
                  : "پرداختی ثبت نشده است."}
            </p>
            {o.state === "awaiting_payment" && <RetryPay id={o.id} />}
          </>
        )}
      </section>
      <Link className="btn link" href={`/m/${o.slug}`}>
        بازگشت به منو
      </Link>
    </div>
  );
}
