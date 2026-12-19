"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { call, errorText, toast } from "@/ui/client/api";

export function PublishForm({
  branch,
  id,
  rev,
  gaps,
  blocked,
}: {
  branch: string;
  id: string;
  rev: number;
  gaps: number;
  blocked: boolean;
}) {
  const router = useRouter();
  const [ok, setOk] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  return (
    <div className="stack-s">
      {gaps > 0 && (
        <label className="check">
          <input type="checkbox" checked={ok} onChange={(e) => setOk(e.target.checked)} /> انتشار با{" "}
          {new Intl.NumberFormat("fa-IR").format(gaps)} جایگاه خالی را تأیید می‌کنم
        </label>
      )}
      {err && (
        <p className="banner err" role="alert">
          {err}
        </p>
      )}
      <button
        className="btn primary big"
        disabled={blocked || busy || (gaps > 0 && !ok)}
        onClick={async () => {
          setBusy(true);
          setErr(null);
          try {
            const r = await call<{ notified: number }>(
              "POST",
              `/api/v1/branches/${branch}/schedules/${id}/publish`,
              { allowGaps: gaps > 0 && ok },
              { idem: true, rev },
            );
            toast(`برنامه منتشر شد؛ ${new Intl.NumberFormat("fa-IR").format(r.notified)} نفر مطلع شدند`);
            router.push(`/manage/${branch}/schedules/${id}`);
            router.refresh();
          } catch (e) {
            setErr(errorText(e));
          } finally {
            setBusy(false);
          }
        }}
      >
        {busy && <span className="spin" aria-hidden="true" />}
        انتشار و اطلاع‌رسانی
      </button>
    </div>
  );
}
