"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Act } from "@/ui/client/kit";
import { call, errorText, toast } from "@/ui/client/api";
import { stepUp } from "@/ui/client/stepup";

export function Inquire({ branch, id }: { branch: string; id: string }) {
  return (
    <Act
      path={`/api/v1/branches/${branch}/payments/${id}/inquire`}
      opts={{ idem: true }}
      className="btn link"
      done="استعلام انجام شد"
    >
      استعلام
    </Act>
  );
}

export function RetryRefund({ branch, id }: { branch: string; id: string }) {
  return (
    <Act
      path={`/api/v1/branches/${branch}/refunds/${id}/retry`}
      opts={{ idem: true }}
      className="btn outline"
      done="استرداد دوباره ارسال شد"
    >
      ارسال دوباره به درگاه
    </Act>
  );
}

export function ConfirmRefund({
  branch,
  id,
  rev,
  suggested,
  sandbox,
}: {
  branch: string;
  id: string;
  rev: number;
  suggested: string;
  sandbox: boolean;
}) {
  const router = useRouter();
  const [ref, setRef] = useState("");
  const [busy, setBusy] = useState(false);
  return (
    <form
      className="row wrap"
      onSubmit={async (e) => {
        e.preventDefault();
        setBusy(true);
        const requestId = crypto.randomUUID();
        try {
          const proof = await stepUp(branch, "refund.confirm", requestId, sandbox);
          await call(
            "POST",
            `/api/v1/branches/${branch}/refunds/${id}/confirm`,
            { reference: ref.trim(), requestId },
            { idem: true, rev, headers: { "x-step-up": proof } },
          );
          toast("استرداد تأیید شد");
          router.refresh();
        } catch (x) {
          toast(errorText(x), "err");
        } finally {
          setBusy(false);
        }
      }}
    >
      <input
        className="input"
        dir="ltr"
        aria-label="مرجع استرداد درگاه"
        placeholder={suggested ? `مرجع درگاه (${suggested})` : "مرجع استرداد درگاه"}
        value={ref}
        onChange={(e) => setRef(e.target.value)}
        required
        minLength={3}
        style={{ maxWidth: 260 }}
      />
      <button className="btn primary" disabled={busy || ref.trim().length < 3}>
        {busy && <span className="spin" aria-hidden="true" />}
        تأیید با احراز دوباره
      </button>
    </form>
  );
}
