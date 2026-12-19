import Link from "next/link";
import { staffScope } from "@/ui/server/staff";
import { listMyPeriods } from "@/modules/availability/service";
import { RuleList, PeriodSummary, type Period } from "@/ui/server/rules";

export const metadata = { title: "دوره‌های حضور" };

export default async function Availability() {
  const { scope } = await staffScope();
  const periods = (await listMyPeriods(scope)) as Period[];
  return (
    <div className="stack">
      <div className="between">
        <h1>امکان حضور</h1>
        <Link className="btn primary" href="/me/availability/new">
          ＋ دورهٔ تازه
        </Link>
      </div>
      <p className="sub">
        زمانی که برای آن پاسخ تأییدشده ندارید، در چیدمان «بسته» حساب می‌شود. پیش‌نویس تا تأیید اثری ندارد.
      </p>
      {periods.length === 0 && <p className="empty">هنوز دوره‌ای ثبت نکرده‌اید.</p>}
      {periods.map((p) => (
        <section key={p.id} className="card pad stack-s">
          <PeriodSummary p={p} />
          {p.rules.some((r) => r.stale) && (
            <p className="banner warn">
              الگوی شیفتی که به آن پاسخ داده بودید تغییر کرده است؛ پاسخ را دوباره تأیید کنید.
            </p>
          )}
          <RuleList rules={p.rules} />
          {!p.expired && (
            <Link className="btn outline" href={`/me/availability/${p.id}`}>
              ویرایش
            </Link>
          )}
        </section>
      ))}
    </div>
  );
}
