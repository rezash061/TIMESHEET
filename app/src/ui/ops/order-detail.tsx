import Link from "next/link";
import { orderView } from "@/modules/ordering/service";
import { listPrints } from "@/modules/printing/service";
import { can, type Scope } from "@/shared/server/authorize";
import { load } from "@/ui/server/page";
import { notFound } from "next/navigation";
import { faDateTime, faDigits, toman, ORDER_STATE_FA, PAYMENT_STATE_FA } from "@/ui/format";
import { OrderActions } from "./order-actions";

type Line = {
  id: string;
  qty: number;
  unit: number;
  note: string | null;
  snapshot: {
    itemName: string;
    variantName: string;
    station: string;
    modifiers: { name: string; price: number }[];
  };
};

export async function OrderDetail({ scope, id, base }: { scope: Scope; id: string; base: string }) {
  const o = await load(orderView(scope.org, scope.branch, id));
  if (!o) notFound();
  const prints = can(scope, "prints.manage")
    ? ((await listPrints(scope, id)) as {
        id: string;
        kind: string;
        station: string | null;
        state: string;
        copyNo: number;
        createdAt: string;
      }[])
    : [];
  const lines = o.lines as Line[];
  const pay = o.payment as {
    id: string;
    state: string;
    amount: number;
    reference: string | null;
    verifiedAt: string | null;
  } | null;
  const refund = o.refund as { id: string; state: string; amount: number; reference: string | null } | null;
  const stations = [...new Set(lines.map((l) => l.snapshot.station))];
  return (
    <>
      <div className="title">
        <Link className="btn link" href={base}>
          ← صف سفارش‌ها
        </Link>
        <div className="row wrap">
          <h1>سفارش #{faDigits(String(o.number))}</h1>
          <span className={`badge ${ORDER_STATE_FA[String(o.state)][1]}`}>
            {ORDER_STATE_FA[String(o.state)][0]}
          </span>
        </div>
        <p>
          میز {faDigits(String(o.table ?? "—"))} · {faDateTime(String(o.createdAt), scope.zone)}
        </p>
      </div>
      {!!o.attention && <p className="banner warn">این سفارش نیاز به بررسی دارد: {String(o.attention)}</p>}
      <div className="cols">
        <section className="card">
          <div className="tablewrap">
            <table className="t">
              <thead>
                <tr>
                  <th>قلم</th>
                  <th>تعداد</th>
                  <th>مبلغ</th>
                </tr>
              </thead>
              <tbody>
                {lines.map((l) => (
                  <tr key={l.id}>
                    <td>
                      <b>{l.snapshot.itemName}</b> · {l.snapshot.variantName}
                      {l.snapshot.modifiers.length > 0 && (
                        <>
                          <br />
                          <small className="sub">{l.snapshot.modifiers.map((m) => m.name).join("، ")}</small>
                        </>
                      )}
                      {l.note && (
                        <>
                          <br />
                          <small>یادداشت: {l.note}</small>
                        </>
                      )}
                    </td>
                    <td>{faDigits(l.qty)}</td>
                    <td>{toman(l.qty * l.unit)}</td>
                  </tr>
                ))}
                <tr>
                  <td colSpan={2}>
                    <b>جمع</b>
                  </td>
                  <td>
                    <b>{toman(Number(o.total))}</b>
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        </section>
        <section className="card pad stack">
          <h2>پرداخت</h2>
          {pay ? (
            <div className="stack-s">
              <span className={`badge ${PAYMENT_STATE_FA[pay.state]?.[1]}`}>
                {PAYMENT_STATE_FA[pay.state]?.[0]}
              </span>
              <small>
                {toman(pay.amount)}{" "}
                {pay.reference && (
                  <>
                    · مرجع <bdi dir="ltr">{pay.reference}</bdi>
                  </>
                )}
              </small>
              {pay.verifiedAt && (
                <small className="sub">تأیید سرور: {faDateTime(pay.verifiedAt, scope.zone)}</small>
              )}
            </div>
          ) : (
            <p className="sub">پرداختی ثبت نشده است.</p>
          )}
          {refund && (
            <p className="box blue">
              استرداد {toman(refund.amount)} · {refund.state}
              {refund.reference && (
                <>
                  {" "}
                  · مرجع <bdi dir="ltr">{refund.reference}</bdi>
                </>
              )}
            </p>
          )}
          <OrderActions
            branch={scope.branch}
            id={id}
            manager={scope.role === "manager"}
            canPrint={can(scope, "prints.manage")}
            state={String(o.state)}
            paymentId={pay?.id ?? null}
            paymentState={pay?.state ?? null}
            hasRefund={!!refund}
            stations={stations}
            printBase={`${base}/${id}/print`}
          />
          {prints.length > 0 && (
            <>
              <h3>سابقهٔ چاپ</h3>
              <ul className="plain">
                {prints.map((p) => (
                  <li key={p.id} className="between task">
                    <span>
                      {p.kind === "receipt"
                        ? "رسید"
                        : `برگهٔ ${p.station === "kitchen" ? "آشپزخانه" : p.station === "bar" ? "بار" : p.station}`}{" "}
                      · نسخهٔ {faDigits(p.copyNo)}
                    </span>
                    <span className="row">
                      <span
                        className={`badge ${p.state === "confirmed" ? "green" : p.state === "failed" ? "rose" : "gray"}`}
                      >
                        {
                          { queued: "در صف", opened: "باز شد", confirmed: "چاپ تأیید شد", failed: "ناموفق" }[
                            p.state
                          ]
                        }
                      </span>
                      <Link className="btn link" href={`${base}/${id}/print?job=${p.id}`}>
                        بازچاپ
                      </Link>
                    </span>
                  </li>
                ))}
              </ul>
            </>
          )}
        </section>
      </div>
    </>
  );
}
