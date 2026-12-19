"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { startRegistration } from "@simplewebauthn/browser";
import { call, errorText, toast } from "./api";

type Cred = { id: string; nickname: string; createdAt: string; lastUsed: string | null };

export function PasskeyManager({ creds }: { creds: Cred[] }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [name, setName] = useState("گوشی من");
  return (
    <div className="stack-s">
      {creds.length === 0 ? (
        <p className="sub">
          هنوز کلید عبوری ثبت نکرده‌اید. با کلید عبور، ورود و تأیید کارهای حساس بدون رمز انجام می‌شود.
        </p>
      ) : (
        <ul className="plain">
          {creds.map((c) => (
            <li key={c.id} className="between task">
              <span>
                <b>{c.nickname || "کلید عبور"}</b>
                <br />
                <small className="sub">
                  ثبت:{" "}
                  {new Intl.DateTimeFormat("fa-IR-u-ca-persian", {
                    dateStyle: "medium",
                    timeZone: "Asia/Tehran",
                  }).format(new Date(c.createdAt))}
                </small>
              </span>
              <button
                className="btn link"
                onClick={async () => {
                  try {
                    await call("POST", "/api/auth/passkey", { phase: "revoke", id: c.id });
                    toast("کلید عبور حذف شد");
                    router.refresh();
                  } catch (e) {
                    toast(errorText(e), "err");
                  }
                }}
              >
                حذف
              </button>
            </li>
          ))}
        </ul>
      )}
      <div className="row wrap">
        <input
          className="input"
          aria-label="نام دستگاه"
          value={name}
          onChange={(e) => setName(e.target.value)}
          maxLength={60}
          style={{ maxWidth: 220 }}
        />
        <button
          className="btn outline"
          disabled={busy}
          onClick={async () => {
            setBusy(true);
            try {
              const o = await call<Parameters<typeof startRegistration>[0]["optionsJSON"]>(
                "POST",
                "/api/auth/passkey",
                { phase: "register-options" },
              );
              const response = await startRegistration({ optionsJSON: o });
              await call("POST", "/api/auth/passkey", { phase: "register-verify", response, nickname: name });
              toast("کلید عبور ثبت شد");
              router.refresh();
            } catch (e) {
              toast((e as Error).name === "NotAllowedError" ? "ثبت کلید عبور لغو شد" : errorText(e), "err");
            } finally {
              setBusy(false);
            }
          }}
        >
          {busy && <span className="spin" aria-hidden="true" />}
          ثبت کلید عبور برای این دستگاه
        </button>
      </div>
    </div>
  );
}
