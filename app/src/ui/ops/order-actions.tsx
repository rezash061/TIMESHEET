"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Act, Dialog } from "@/ui/client/kit";
import { call, errorText, toast } from "@/ui/client/api";

export function OrderActions(p: {
  branch: string;
  id: string;
  manager: boolean;
  canPrint: boolean;
  state: string;
  paymentId: string | null;
  paymentState: string | null;
  hasRefund: boolean;
  stations: string[];
  printBase: string;
}) {
  const router = useRouter();
  const [refund, setRefund] = useState(false);
  const [reason, setReason] = useState("");
  async function print(kind: "receipt" | "station", station?: string) {
    try {
      const r = await call<{ id: string }>(
        "POST",
        `/api/v1/branches/${p.branch}/orders/${p.id}/print`,
        { kind, station },
        { idem: true },
      );
      router.push(`${p.printBase}?job=${r.id}`);
    } catch (e) {
      toast(errorText(e), "err");
    }
  }
  return (
    <div className="stack-s">
      {p.manager && p.paymentId && (p.paymentState === "pending" || p.paymentState === "unknown") && (
        <Act
          path={`/api/v1/branches/${p.branch}/payments/${p.paymentId}/inquire`}
          opts={{ idem: true }}
          className="btn outline"
          done="نتیجهٔ استعلام دریافت شد"
        >
          استعلام از درگاه
        </Act>
      )}
      {p.canPrint && p.state !== "awaiting_payment" && (
        <div className="row wrap">
          <button className="btn outline" onClick={() => print("receipt")}>
            چاپ رسید
          </button>
          {p.stations.map((s) => (
            <button key={s} className="btn outline" onClick={() => print("station", s)}>
              برگهٔ {s === "kitchen" ? "آشپزخانه" : s === "bar" ? "بار" : s}
            </button>
          ))}
        </div>
      )}
      {p.manager &&
        p.paymentState === "paid" &&
        !p.hasRefund &&
        (p.state === "served" || p.state === "ready" || p.state === "preparing") && (
          <button className="btn link" onClick={() => setRefund(true)}>
            درخواست استرداد
          </button>
        )}
      <Dialog open={refund} onClose={() => setRefund(false)} title="درخواست استرداد">
        <p>استرداد به درگاه ارسال می‌شود و تا ثبت مرجع درگاه و تأیید شما باز می‌ماند.</p>
        <div className="field">
          <label htmlFor="rreason">دلیل</label>
          <input id="rreason" className="input" value={reason} onChange={(e) => setReason(e.target.value)} />
        </div>
        <Act
          path={`/api/v1/branches/${p.branch}/orders/${p.id}/refund`}
          body={{ reason }}
          opts={{ idem: true }}
          className="btn danger"
          disabled={reason.trim().length < 3}
          done="درخواست استرداد ثبت شد"
          then={() => location.reload()}
        >
          ثبت استرداد
        </Act>
      </Dialog>
    </div>
  );
}
