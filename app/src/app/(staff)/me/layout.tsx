import Link from "next/link";
import { staffScope } from "@/ui/server/staff";
import { unreadCount } from "@/modules/notifications/service";
import { Logo, Icon } from "@/ui/icons";
import { StaffNav } from "@/ui/client/staff-nav";
import { TestMode } from "@/ui/server/testmode";

export default async function StaffLayout({ children }: { children: React.ReactNode }) {
  const { scope, branches } = await staffScope();
  const unread = await unreadCount(scope);
  return (
    <div data-panel="staff">
      <TestMode />
      <header className="staff-head">
        <Link href="/me" className="row" style={{ textDecoration: "none", color: "inherit" }}>
          <Logo size={30} />
          <b>{scope.branchName}</b>
        </Link>
        <div className="row">
          {branches.length > 1 && (
            <Link className="btn link" href="/launch">
              تغییر شعبه
            </Link>
          )}
          {scope.role === "manager" && (
            <Link className="btn link" href={`/manage/${scope.branch}`}>
              پنل مدیر
            </Link>
          )}
          <Link className="btn link" href="/me/account" aria-label="حساب و دستگاه">
            <Icon name="user" />
          </Link>
        </div>
      </header>
      <main id="main" className="staff">
        {children}
      </main>
      <StaffNav unread={unread} />
    </div>
  );
}
