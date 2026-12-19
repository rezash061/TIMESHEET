import { notFound } from "next/navigation";
import Link from "next/link";
import { getPrint } from "@/modules/printing/service";
import type { Scope } from "@/shared/server/authorize";
import { load } from "@/ui/server/page";
import { faDateTime, faDigits, toman } from "@/ui/format";
import { PrintControls } from "./print-controls";

type Payload = {
  kind: "receipt" | "station";
  branch?: string;
  station?: string;
  table: string | null;
  number: number;
  createdAt: string;
  zone: string;
  total?: number;
  payment?: { state: string; reference: string | null } | null;
  lines: {
    qty: number;
    unit?: number;
    name: string;
    variant: string;
    modifiers: string[];
    note: string | null;
  }[];
  tracking?: string;
};

export async function PrintView({ scope, job, back }: { scope: Scope; job: string; back: string }) {
  const p = (await load(getPrint(scope, job))) as {
    id: string;
    state: string;
    copyNo: number;
    rev: number;
    payload: Payload;
    kind: string;
  };
  if (!p) notFound();
  const d = p.payload;
  return (
    <>
      <div className="noprint title">
        <Link className="btn link" href={back}>
          ← سفارش
        </Link>
        <h1>چاپ و بازچاپ</h1>
        <p>باز شدن پنجرهٔ چاپ به معنی چاپ موفق نیست؛ پس از دیدن کاغذ، نتیجه را ثبت کنید.</p>
        <PrintControls branch={scope.branch} id={p.id} state={p.state} rev={p.rev} />
      </div>
      <article className="receipt" aria-label="پیش‌نمایش چاپ ۸۰ میلی‌متری">
        {p.copyNo > 1 && <div className="dup">نسخهٔ تکراری · {faDigits(p.copyNo)}</div>}
        <h2>
          {d.kind === "receipt"
            ? d.branch
            : `برگهٔ ${d.station === "kitchen" ? "آشپزخانه" : d.station === "bar" ? "بار" : d.station}`}
        </h2>
        <div>
          سفارش #{faDigits(d.number)} · میز {faDigits(d.table ?? "—")}
        </div>
        <div>{faDateTime(d.createdAt, d.zone)}</div>
        <hr />
        <table>
          <tbody>
            {d.lines.map((l, i) => (
              <tr key={i}>
                <td>
                  {faDigits(l.qty)}× {l.name} ({l.variant})
                  {l.modifiers.length > 0 && <div>+ {l.modifiers.join("، ")}</div>}
                  {l.note && <div>یادداشت: {l.note}</div>}
                </td>
                {d.kind === "receipt" && (
                  <td style={{ textAlign: "left" }}>{toman((l.unit ?? 0) * l.qty).replace(" تومان", "")}</td>
                )}
              </tr>
            ))}
          </tbody>
        </table>
        {d.kind === "receipt" && (
          <>
            <hr />
            <div className="between">
              <b>جمع</b>
              <b>{toman(d.total ?? 0)}</b>
            </div>
            <div>پرداخت: {d.payment?.state === "paid" ? "پرداخت شده" : "پرداخت نشده"}</div>
            {d.payment?.reference && (
              <div>
                مرجع: <bdi dir="ltr">{d.payment.reference}</bdi>
              </div>
            )}
            <div>کد پیگیری: {d.tracking}</div>
          </>
        )}
      </article>
    </>
  );
}
