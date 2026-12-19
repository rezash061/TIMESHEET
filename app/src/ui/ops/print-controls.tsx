"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { call, errorText, toast } from "@/ui/client/api";

export function PrintControls({
  branch,
  id,
  state,
  rev,
}: {
  branch: string;
  id: string;
  state: string;
  rev: number;
}) {
  const router = useRouter();
  const [st, setSt] = useState(state);
  const [r, setR] = useState(rev);
  const [failure, setFailure] = useState("");
  const set = async (next: "opened" | "confirmed" | "failed") => {
    try {
      const out = await call<{ state: string; rev: number }>(
        "PATCH",
        `/api/v1/branches/${branch}/prints/${id}`,
        { state: next, failure: next === "failed" ? failure || "نامشخص" : undefined },
        { idem: true, rev: r },
      );
      setSt(out.state);
      setR(out.rev);
      return true;
    } catch (e) {
      toast(errorText(e), "err");
      return false;
    }
  };
  return (
    <div className="stack-s">
      <div className="row wrap">
        <button
          className="btn primary"
          disabled={st === "confirmed" || st === "failed"}
          onClick={async () => {
            if (st === "queued" && !(await set("opened"))) return;
            window.print();
          }}
        >
          باز کردن پنجرهٔ چاپ
        </button>
        <button
          className="btn outline"
          disabled={st !== "opened"}
          onClick={async () => (await set("confirmed")) && (toast("چاپ تأیید شد"), router.refresh())}
        >
          کاغذ چاپ شد
        </button>
      </div>
      {(st === "queued" || st === "opened") && (
        <div className="row wrap">
          <input
            className="input"
            aria-label="علت خطای چاپ"
            placeholder="علت خطا (کاغذ، اتصال، …)"
            value={failure}
            onChange={(e) => setFailure(e.target.value)}
            style={{ maxWidth: 260 }}
          />
          <button
            className="btn link"
            onClick={async () =>
              (await set("failed")) && toast("خطای چاپ ثبت شد؛ سفارش و پرداخت تغییری نکرد")
            }
          >
            چاپ نشد
          </button>
        </div>
      )}
      <small className="sub">
        وضعیت: {{ queued: "در صف", opened: "پنجره باز شد", confirmed: "تأیید شد", failed: "ناموفق" }[st]}
      </small>
    </div>
  );
}
