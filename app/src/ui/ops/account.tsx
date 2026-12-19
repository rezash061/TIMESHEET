import { listPasskeys } from "@/modules/identity/service";
import { myPush } from "@/modules/notifications/service";
import { config } from "@/shared/server/config";
import type { Scope } from "@/shared/server/authorize";
import type { Session } from "@/shared/server/session";
import { PasskeyManager } from "@/ui/client/passkeys";
import { InstallCard, PushToggle } from "@/ui/client/device";
import { LogoutButton } from "@/ui/client/logout";
import Link from "next/link";

export async function AccountView({ session, scope }: { session: Session; scope: Scope }) {
  const creds = JSON.parse(JSON.stringify(await listPasskeys(session))) as {
    id: string;
    nickname: string;
    createdAt: string;
    lastUsed: string | null;
  }[];
  const push = await myPush(scope);
  return (
    <>
      <div className="title">
        <h1>حساب و دستگاه</h1>
        <p>
          {session.displayName} · <bdi>{session.email}</bdi>
        </p>
      </div>
      <div className="grid2">
        <section className="card pad stack">
          <h2>کلید عبور</h2>
          <PasskeyManager creds={creds} />
        </section>
        <section className="card pad stack">
          <h2>نصب برنامه</h2>
          <InstallCard />
          <h2>اعلان‌ها</h2>
          <PushToggle branch={scope.branch} vapid={config().VAPID_PUBLIC_KEY} existing={push.length} />
          <p className="sub">متن اعلان روی صفحهٔ قفل عمومی است و نام، مبلغ یا علت مرخصی را نشان نمی‌دهد.</p>
        </section>
        <section className="card pad stack">
          <h2>پنل‌ها</h2>
          <Link className="btn outline" href="/launch">
            تغییر شعبه یا پنل
          </Link>
          <LogoutButton className="btn outline" />
        </section>
      </div>
    </>
  );
}
