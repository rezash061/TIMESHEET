import { redirect } from "next/navigation";
import { config } from "@/shared/server/config";
import { currentSession } from "@/shared/server/session";
import { safeNext, sandboxIdentities } from "@/modules/identity/service";
import { Logo } from "@/ui/icons";
import { LoginClient } from "./login-client";

export const metadata = { title: "ورود" };

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string; error?: string }>;
}) {
  const sp = await searchParams;
  const next = safeNext(sp.next);
  if (await currentSession()) redirect(next);
  const c = config();
  const ids = c.sandbox ? await sandboxIdentities() : [];
  const oidc = !!(c.OIDC_ISSUER && c.OIDC_CLIENT_ID);
  return (
    <main id="main" className="auth">
      <div className="card pad stack">
        <div className="row">
          <Logo size={44} />
          <div>
            <h1>ورود به سرو</h1>
            <p className="sub">مدیریت شیفت، کارکرد، منو و سفارش</p>
          </div>
        </div>
        {sp.error && (
          <p className="banner err" role="alert">
            ورود کامل نشد. دوباره تلاش کنید.
          </p>
        )}
        {!c.sandbox && c.missing.includes("identity") && (
          <p className="banner err" role="alert">
            ورود سازمانی هنوز پیکربندی نشده است. مدیر سامانه باید ارائه‌دهندهٔ هویت را تنظیم کند.
          </p>
        )}
        <LoginClient next={next} oidc={oidc} identities={ids} />
      </div>
    </main>
  );
}
