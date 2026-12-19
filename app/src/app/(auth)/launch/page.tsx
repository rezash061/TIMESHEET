import Link from "next/link";
import { redirect } from "next/navigation";
import { requireSession, branchesOf } from "@/ui/server/page";
import { Logo, Icon } from "@/ui/icons";
import { LogoutButton } from "@/ui/client/logout";

export const metadata = { title: "انتخاب پنل" };

/** Start URL of the installed app: sends each person to the panel their membership allows. */
export default async function Launch({ searchParams }: { searchParams: Promise<{ to?: string }> }) {
  const { to } = await searchParams;
  const session = await requireSession();
  const all = await branchesOf(session);
  if (all.length === 1) {
    const b = all[0];
    if (b.role === "manager") redirect(`/manage/${b.branch}${to === "orders" ? "/orders" : ""}`);
    redirect(`/api/auth/branch?branch=${b.branch}&next=${to === "clock" ? "/me/clock" : "/me"}`);
  }
  return (
    <main id="main" className="auth">
      <div className="card pad stack">
        <div className="row">
          <Logo size={40} />
          <div>
            <h1>سلام {session.displayName}</h1>
            <p className="sub">کدام پنل را باز می‌کنید؟</p>
          </div>
        </div>
        {all.length === 0 ? (
          <div className="stack">
            <p className="empty">هنوز عضو هیچ شعبه‌ای نیستید. اگر دعوت‌نامه دارید، پیوند آن را باز کنید.</p>
            <Link className="btn primary big block" href="/setup">
              راه‌اندازی مجموعهٔ تازه
            </Link>
          </div>
        ) : (
          <ul className="plain stack-s">
            {all.map((b) => (
              <li key={b.member}>
                <Link
                  className="candidate"
                  href={
                    b.role === "manager"
                      ? `/manage/${b.branch}`
                      : `/api/auth/branch?branch=${b.branch}&next=/me`
                  }
                  prefetch={false}
                >
                  <span className="ic">
                    <Icon name={b.role === "manager" ? "home" : "user"} />
                  </span>
                  <span className="stack-s grow">
                    <b>
                      {b.orgName} • {b.branchName}
                    </b>
                    <small>{b.role === "manager" ? "پنل مدیریت" : "پنل کارکنان"}</small>
                  </span>
                </Link>
                {b.role === "manager" && (
                  <Link
                    className="btn link"
                    href={`/api/auth/branch?branch=${b.branch}&next=/me`}
                    prefetch={false}
                  >
                    پنل شخصی من در این شعبه
                  </Link>
                )}
              </li>
            ))}
          </ul>
        )}
        <div className="between">
          <Link className="btn link" href="/setup">
            مجموعهٔ تازه
          </Link>
          <LogoutButton />
        </div>
      </div>
    </main>
  );
}
