"use client";

import { useState } from "react";
import { startAuthentication } from "@simplewebauthn/browser";
import { call, errorText } from "@/ui/client/api";

type Identity = { id: string; name: string; email: string; memberships: string };

export function LoginClient({
  next,
  oidc,
  identities,
}: {
  next: string;
  oidc: boolean;
  identities: Identity[];
}) {
  const [busy, setBusy] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const go = () => location.assign(next);
  async function passkey() {
    setErr(null);
    setBusy("passkey");
    try {
      const o = await call<
        { challengeId: string } & Parameters<typeof startAuthentication>[0]["optionsJSON"]
      >("POST", "/api/auth/passkey", {
        phase: "login-options",
      });
      const response = await startAuthentication({ optionsJSON: o });
      await call("POST", "/api/auth/passkey", {
        phase: "login-verify",
        challengeId: o.challengeId,
        response,
      });
      go();
    } catch (e) {
      setErr((e as Error).name === "NotAllowedError" ? "ورود با کلید عبور لغو شد" : errorText(e));
    } finally {
      setBusy(null);
    }
  }
  return (
    <div className="stack">
      {oidc && (
        <a className="btn primary big block" href={`/api/auth/oidc/start?next=${encodeURIComponent(next)}`}>
          ورود با حساب سازمانی
        </a>
      )}
      <button className="btn outline big block" onClick={passkey} disabled={!!busy}>
        {busy === "passkey" && <span className="spin" aria-hidden="true" />}
        ورود با کلید عبور (Passkey)
      </button>
      {err && (
        <p className="banner err" role="alert">
          {err}
        </p>
      )}
      {identities.length > 0 && (
        <section className="stack-s" aria-labelledby="sbx">
          <h2 id="sbx">هویت‌های آزمایشی محلی</h2>
          <p className="sub">
            فقط در حالت آزمایشی. دسترسی هر هویت از عضویت ثبت‌شده در پایگاه داده می‌آید و انتخاب نقش وجود
            ندارد.
          </p>
          <ul className="stack-s plain">
            {identities.map((i) => (
              <li key={i.id}>
                <button
                  className="candidate"
                  disabled={!!busy}
                  onClick={async () => {
                    setBusy(i.id);
                    setErr(null);
                    try {
                      await call("POST", "/api/auth/sandbox", { account: i.id });
                      go();
                    } catch (e) {
                      setErr(errorText(e));
                      setBusy(null);
                    }
                  }}
                >
                  <span className="stack-s" style={{ textAlign: "start" }}>
                    <b>{i.name}</b>
                    <small>
                      <bdi>{i.email}</bdi> • {i.memberships}
                    </small>
                  </span>
                  {busy === i.id && <span className="spin" aria-hidden="true" />}
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
