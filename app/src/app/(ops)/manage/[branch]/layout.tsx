import Link from "next/link";
import { pageScope } from "@/ui/server/page";
import { one, pool } from "@/shared/server/db";
import { Icon, Logo } from "@/ui/icons";
import { ManagerNav, PhoneNav } from "@/ui/client/manager-nav";
import { TestMode } from "@/ui/server/testmode";
import { faDay, initials } from "@/ui/format";
import { todayIn } from "@/shared/time/zone";

export default async function ManagerLayout({
  children,
  params,
}: {
  children: React.ReactNode;
  params: Promise<{ branch: string }>;
}) {
  const { branch } = await params;
  const { session, scope } = await pageScope(branch, "manager");
  const base = `/manage/${branch}`;
  const c = (await one<{ gaps: number; urgent: number; org: string }>(
    pool(),
    `SELECT (SELECT count(*)::int FROM slots sl JOIN shifts sh ON sh.org=sl.org AND sh.branch=sl.branch AND sh.id=sl.shift
               JOIN schedules sc ON sc.org=sh.org AND sc.branch=sh.branch AND sc.id=sh.schedule
              WHERE sl.org=$1 AND sl.branch=$2 AND sc.state='published' AND sl.person IS NULL AND upper(sh.span)>now()) AS gaps,
            (SELECT count(*)::int FROM leaves WHERE org=$1 AND branch=$2 AND state='pending')
          + (SELECT count(*)::int FROM corrections WHERE org=$1 AND branch=$2 AND state='pending')
          + (SELECT count(*)::int FROM orders WHERE org=$1 AND branch=$2 AND attention IS NOT NULL AND state NOT IN ('served','cancelled')) AS urgent,
            (SELECT name FROM organizations WHERE id=$1) AS org`,
    [scope.org, scope.branch],
  ))!;
  return (
    <div data-panel="manager">
      <aside className="shell-side" aria-label="ناوبری مدیریت">
        <div className="logo">
          <Logo />
          <strong>سرو</strong>
          <small>مدیریت کافه</small>
        </div>
        <div className="branchbox row">
          <span className="ic">
            <Icon name="cup" />
          </span>
          <div className="navtext">
            <b>{c.org}</b>
            <br />
            <small>{scope.branchName}</small>
          </div>
        </div>
        <nav aria-label="بخش‌ها" className="stack-s" style={{ display: "contents" }}>
          <ManagerNav base={base} gaps={c.gaps} />
        </nav>
        <Link
          href={`${base}/account`}
          className="row profile"
          style={{ marginTop: 12, textDecoration: "none" }}
        >
          <span className="avatar">{initials(session.displayName)}</span>
          <span className="navtext">
            <b>{session.displayName}</b>
            <br />
            <small>مدیر شعبه</small>
          </span>
        </Link>
      </aside>
      <TestMode />
      <header className="shell-head">
        <div className="row">
          <span className="desktop-only sub">پنل مدیریت /</span>
          <b>{scope.branchName}</b>
        </div>
        <div className="row">
          <span className="row sub desktop-only">
            <Icon name="cal" />
            {faDay(todayIn(scope.zone), { weekday: true, year: true })}
          </span>
          <Link
            href={base}
            className={`btn outline ${c.urgent ? "bell" : ""}`}
            aria-label={`نیاز به رسیدگی: ${c.urgent}`}
          >
            <Icon name="bell" />
            {c.urgent > 0 && <span className="count">{new Intl.NumberFormat("fa-IR").format(c.urgent)}</span>}
          </Link>
        </div>
      </header>
      <main id="main" className="shell-main">
        {children}
      </main>
      <PhoneNav base={base} />
    </div>
  );
}
