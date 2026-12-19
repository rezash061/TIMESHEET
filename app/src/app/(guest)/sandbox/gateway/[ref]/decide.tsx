"use client";

import { useState } from "react";
import { call, errorText } from "@/ui/client/api";

const OUT: [string, string, string][] = [
  ["success", "پرداخت موفق", "btn primary big block"],
  ["failure", "پرداخت ناموفق", "btn outline big block"],
  ["pending", "بدون پاسخ (نامشخص)", "btn outline block"],
  ["delayed", "تأیید با تأخیر ۲۰ ثانیه", "btn outline block"],
  ["duplicate", "بازگشت تکراری", "btn outline block"],
  ["mismatch", "مبلغ نامطابق", "btn outline block"],
];

export function Decide({ ref_ }: { ref_: string }) {
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  return (
    <div className="stack-s">
      {OUT.map(([k, t, c]) => (
        <button
          key={k}
          className={c}
          disabled={busy}
          onClick={async () => {
            setBusy(true);
            try {
              await call("POST", `/api/sandbox/gateway/${ref_}`, { outcome: k });
              if (k === "duplicate")
                await fetch(`/api/v1/payments/sandbox/callback`, {
                  method: "POST",
                  headers: { "content-type": "application/json" },
                  body: JSON.stringify({ ref: ref_ }),
                });
              location.assign(`/api/v1/payments/sandbox/callback?ref=${encodeURIComponent(ref_)}`);
            } catch (e) {
              setErr(errorText(e));
              setBusy(false);
            }
          }}
        >
          {t}
        </button>
      ))}
      {err && <p className="banner err">{err}</p>}
    </div>
  );
}
