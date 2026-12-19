import { loadGuestOrder } from "@/ui/guest/track-data";
import { NoAccess } from "@/ui/guest/no-access";
import { faDateTime, faDigits, toman } from "@/ui/format";
import { isUuid } from "@/shared/server/authorize";
import { ShareReceipt } from "./share";

export const metadata = { title: "رسید دیجیتال" };

export default async function Receipt({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const o = isUuid(id) ? await loadGuestOrder(id) : null;
  if (!o || o.payment?.state !== "paid") return <NoAccess />;
  return (
    <div className="stack" style={{ paddingTop: 16 }}>
      <article className="receipt card" aria-label="رسید">
        <h2>{o.branchName}</h2>
        <div>
          سفارش #{faDigits(o.number)} · میز {faDigits(o.table ?? "—")}
        </div>
        <div>{faDateTime(o.createdAt, o.zone)}</div>
        <hr />
        <table>
          <tbody>
            {o.lines.map((l) => (
              <tr key={l.id}>
                <td>
                  {faDigits(l.qty)}× {l.snapshot.itemName} ({l.snapshot.variantName})
                  {l.snapshot.modifiers.length > 0 && (
                    <div>+ {l.snapshot.modifiers.map((m) => m.name).join("، ")}</div>
                  )}
                </td>
                <td style={{ textAlign: "left" }}>{toman(l.unit * l.qty).replace(" تومان", "")}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <hr />
        <div className="between">
          <b>جمع</b>
          <b>{toman(o.total)}</b>
        </div>
        <div>
          پرداخت: تأیید شده {o.payment.verifiedAt && `در ${faDateTime(o.payment.verifiedAt, o.zone)}`}
        </div>
        {o.payment.reference && (
          <div>
            مرجع: <bdi dir="ltr">{o.payment.reference}</bdi>
          </div>
        )}
        {o.refund && (
          <div>
            استرداد: {toman(o.refund.amount)} ({o.refund.state === "confirmed" ? "انجام شد" : "در جریان"})
          </div>
        )}
      </article>
      <ShareReceipt />
    </div>
  );
}
