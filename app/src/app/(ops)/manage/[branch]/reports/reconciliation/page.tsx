import Link from "next/link";
import { pageScope } from "@/ui/server/page";
import { reconciliation } from "@/modules/payments/service";
import { config } from "@/shared/server/config";
import { faDateTime, faDigits, toman, PAYMENT_STATE_FA, ORDER_STATE_FA } from "@/ui/format";
import { Inquire, ConfirmRefund, RetryRefund } from "./actions";

export const metadata = { title: "تطبیق و استرداد" };

type P = {
  id: string;
  state: string;
  amount: number;
  provider: string;
  reference: string | null;
  createdAt: string;
  failure: string | null;
  order: string;
  number: number;
  orderState: string;
  attention: string | null;
};
type R = {
  id: string;
  state: string;
  amount: number;
  reason: string;
  reference: string | null;
  createdAt: string;
  confirmedAt: string | null;
  rev: number;
  order: string;
  number: number;
  paymentRef: string;
};

const REFUND_FA: Record<string, [string, string]> = {
  requested: ["ثبت شده", "orange"],
  processing: ["در انتظار تأیید مرجع", "blue"],
  failed: ["ناموفق", "rose"],
  confirmed: ["تأیید شده", "green"],
};

export default async function Recon({ params }: { params: Promise<{ branch: string }> }) {
  const { branch } = await params;
  const { scope } = await pageScope(branch, "manager");
  const r = await reconciliation(scope);
  const pays = r.payments as P[];
  const refunds = r.refunds as R[];
  const base = `/manage/${branch}`;
  return (
    <>
      <div className="between title">
        <div>
          <h1>تطبیق و استرداد</h1>
          <p>نتیجهٔ صفحهٔ بازگشت درگاه ملاک نیست؛ وضعیت فقط با استعلام سرور قطعی می‌شود.</p>
        </div>
        <Link className="btn outline" href={`${base}/reports`}>
          گزارش دوره
        </Link>
      </div>
      <section className="card">
        <div className="panelhead between">
          <h2>پرداخت‌های نامشخص یا نیازمند بررسی</h2>
          <span className={`badge ${pays.length ? "orange" : "green"}`}>{faDigits(pays.length)}</span>
        </div>
        {pays.length === 0 ? (
          <p className="empty">موردی برای تطبیق نیست.</p>
        ) : (
          <div className="tablewrap">
            <table className="t">
              <thead>
                <tr>
                  <th>سفارش</th>
                  <th>مبلغ</th>
                  <th>پرداخت</th>
                  <th>سفارش</th>
                  <th>زمان</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {pays.map((p) => (
                  <tr key={p.id}>
                    <td>
                      <Link href={`${base}/orders/${p.order}`}>#{faDigits(p.number)}</Link>
                    </td>
                    <td>{toman(p.amount)}</td>
                    <td>
                      <span className={`badge ${PAYMENT_STATE_FA[p.state]?.[1]}`}>
                        {PAYMENT_STATE_FA[p.state]?.[0]}
                      </span>
                      {p.failure && <small className="sub"> {p.failure}</small>}
                    </td>
                    <td>
                      <span className={`badge ${ORDER_STATE_FA[p.orderState]?.[1]}`}>
                        {ORDER_STATE_FA[p.orderState]?.[0]}
                      </span>
                      {p.attention && <small> {p.attention}</small>}
                    </td>
                    <td>{faDateTime(p.createdAt, scope.zone)}</td>
                    <td>
                      {(p.state === "pending" || p.state === "unknown") && p.reference && (
                        <Inquire branch={branch} id={p.id} />
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
      <section className="card mt">
        <div className="panelhead">
          <h2>استردادها</h2>
        </div>
        {refunds.length === 0 ? (
          <p className="empty">استردادی ثبت نشده است.</p>
        ) : (
          <div className="pad">
            {refunds.map((x) => (
              <div key={x.id} className="task stack-s">
                <div className="between">
                  <b>
                    <Link href={`${base}/orders/${x.order}`}>سفارش #{faDigits(x.number)}</Link> ·{" "}
                    {toman(x.amount)}
                  </b>
                  <span className={`badge ${REFUND_FA[x.state][1]}`}>{REFUND_FA[x.state][0]}</span>
                </div>
                <small className="sub">
                  {x.reason} · {faDateTime(x.createdAt, scope.zone)}
                  {x.reference && (
                    <>
                      {" "}
                      · مرجع <bdi dir="ltr">{x.reference}</bdi>
                    </>
                  )}
                </small>
                {x.state === "processing" && (
                  <ConfirmRefund
                    branch={branch}
                    id={x.id}
                    rev={x.rev}
                    suggested={x.reference ?? ""}
                    sandbox={config().sandbox}
                  />
                )}
                {x.state === "failed" && <RetryRefund branch={branch} id={x.id} />}
              </div>
            ))}
          </div>
        )}
      </section>
    </>
  );
}
