"use client";

import { useState } from "react";
import { call, errorText } from "@/ui/client/api";

export function ConfirmTable({ slug, code }: { slug: string; code: string }) {
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  return (
    <>
      <button
        className="btn primary big block"
        disabled={busy}
        onClick={async () => {
          setBusy(true);
          setErr(null);
          try {
            await call("POST", `/api/v1/public/${slug}/visit`, { code });
            // drop the table code from the address bar and history
            location.replace(`/m/${slug}`);
          } catch (e) {
            setErr(errorText(e));
            setBusy(false);
          }
        }}
      >
        {busy && <span className="spin" aria-hidden="true" />}
        تأیید و دیدن منو
      </button>
      {err && (
        <p className="banner err" role="alert">
          {err}
        </p>
      )}
    </>
  );
}
