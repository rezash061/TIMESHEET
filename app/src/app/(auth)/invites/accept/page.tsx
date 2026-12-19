import Link from "next/link";
import { currentSession } from "@/shared/server/session";
import { peekInvite } from "@/modules/tenancy/service";
import { Logo } from "@/ui/icons";
import { AcceptInvite } from "./accept";

export const metadata = { title: "پذیرش دعوت" };

const ROLE = { manager: "مدیر", employee: "کارمند" } as Record<string, string>;
const STATE: Record<string, string> = {
  used: "این دعوت‌نامه قبلاً استفاده شده است.",
  revoked: "این دعوت‌نامه باطل شده است. از مدیر شعبه دعوت تازه بخواهید.",
  expired: "مهلت این دعوت‌نامه تمام شده است. از مدیر شعبه دعوت تازه بخواهید.",
};

export default async function Accept({ searchParams }: { searchParams: Promise<{ token?: string }> }) {
  const { token = "" } = await searchParams;
  const inv = token.length >= 10 && token.length <= 100 ? await peekInvite(token) : undefined;
  const session = await currentSession();
  const self = `/invites/accept?token=${encodeURIComponent(token)}`;
  return (
    <main id="main" className="auth">
      <div className="card pad stack">
        <div className="row">
          <Logo size={40} />
          <h1>پذیرش دعوت</h1>
        </div>
        {!inv ? (
          <p className="banner err">
            دعوت‌نامه پیدا نشد. پیوند را کامل باز کنید یا از مدیر شعبه بخواهید دوباره بفرستد.
          </p>
        ) : (
          <>
            <div className="box gray">
              <b>
                {inv.orgName} • {inv.branchName}
              </b>
              <br />
              نقش: {ROLE[inv.role]}
              <br />
              ایمیل دعوت‌شده: <bdi>{inv.email}</bdi>
            </div>
            {inv.state !== "valid" ? (
              <p className="banner warn">{STATE[inv.state]}</p>
            ) : !session ? (
              <Link className="btn primary big block" href={`/login?next=${encodeURIComponent(self)}`}>
                ورود برای پذیرش
              </Link>
            ) : (session.email ?? "").toLowerCase() !== inv.email ? (
              <div className="stack">
                <p className="banner warn">
                  با حساب <bdi>{session.email}</bdi> وارد شده‌اید، اما دعوت برای <bdi>{inv.email}</bdi> است.
                  با حساب درست وارد شوید.
                </p>
              </div>
            ) : (
              <AcceptInvite token={token} />
            )}
          </>
        )}
      </div>
    </main>
  );
}
