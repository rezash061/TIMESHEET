import Link from "next/link";
import { staffScope } from "@/ui/server/staff";
import { staffToday } from "@/modules/reporting/dashboard";
import { myClockState } from "@/modules/attendance/service";
import { config } from "@/shared/server/config";
import { can } from "@/shared/server/authorize";
import { needsReminder } from "@/modules/availability/service";
import { faDay, faTime, faDateTime } from "@/ui/format";
import { ClockPanel } from "@/ui/client/clock";
import { localDate } from "@/shared/time/zone";

export const metadata = { title: "امروز من" };

export default async function StaffToday() {
  const { scope, session } = await staffScope();
  const z = scope.zone;
  const [t, clock, missing] = await Promise.all([
    staffToday(scope),
    myClockState(scope),
    needsReminder(scope),
  ]);
  const shifts = t.shifts as {
    slot: string;
    start: string;
    end: string;
    label: string;
    skill: string;
    day: string;
  }[];
  const offers = t.offers as { id: string; expires: string; start: string; end: string; skill: string }[];
  const next = shifts[0];
  const needAvail = missing.some((m) => m.id === scope.member);
  return (
    <div className="stack">
      <h1>سلام {session.displayName.split(" ")[0]}</h1>
      {needAvail && (
        <Link href="/me/availability" className="banner warn" style={{ display: "block" }}>
          امکان حضور هفتهٔ بعد را ثبت نکرده‌اید؛ بدون آن، همهٔ زمان‌های شما «بسته» حساب می‌شود. ثبت امکان حضور ←
        </Link>
      )}
      {offers.map((o) => (
        <Link
          key={o.id}
          href={`/me/offers/${o.id}`}
          className="box blue"
          style={{ display: "block", textDecoration: "none", color: "inherit" }}
        >
          <b>پیشنهاد شیفت</b> · {o.skill} · {faDay(localDate(new Date(o.start), z), { weekday: true })}{" "}
          {faTime(o.start, z)} تا {faTime(o.end, z)}
          <br />
          <small>مهلت پاسخ تا {faDateTime(o.expires, z)}</small>
        </Link>
      ))}
      <section className="card pad stack-s">
        <h2>شیفت بعدی</h2>
        {next ? (
          <Link href={`/me/shifts/${next.slot}`} style={{ textDecoration: "none", color: "inherit" }}>
            <b>
              {faDay(next.day, { weekday: true })} · {next.label}
            </b>
            <br />
            {faTime(next.start, z)} تا {faTime(next.end, z)} · {next.skill}
          </Link>
        ) : (
          <p className="sub">شیفت منتشرشدهٔ آینده‌ای ندارید.</p>
        )}
      </section>
      <ClockPanel
        branch={scope.branch}
        initial={JSON.parse(JSON.stringify(clock))}
        stepUpRequired={scope.policy.stepUp.clock}
        zone={scope.zone}
        sandbox={config().sandbox}
      />
      <section className="card pad">
        <div className="grid2">
          <Link className="btn outline" href="/me/leaves">
            مرخصی‌های من
          </Link>
          <Link className="btn outline" href="/me/offers">
            پیشنهادهای شیفت
          </Link>
          {can(scope, "orders.manage") && (
            <Link className="btn outline" href="/me/queue">
              صف سفارش‌ها
            </Link>
          )}
          <Link className="btn outline" href="/me/account">
            حساب و دستگاه
          </Link>
        </div>
      </section>
    </div>
  );
}
