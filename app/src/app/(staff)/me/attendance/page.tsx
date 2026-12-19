import Link from "next/link";
import { staffScope } from "@/ui/server/staff";
import { listAttendance, timeReport } from "@/modules/attendance/service";
import { addDays, todayIn } from "@/shared/time/zone";
import { faDateTime, faDuration, faTime } from "@/ui/format";

export const metadata = { title: "کارکرد من" };

type E = {
  id: string;
  started: string;
  ended: string | null;
  flags: string[];
  approvedAt: string | null;
  netSec: number | null;
  corrections: { state: string }[] | null;
};

export default async function MyAttendance() {
  const { scope } = await staffScope();
  const until = addDays(todayIn(scope.zone), 1);
  const from = addDays(until, -30);
  const [entries, rep] = await Promise.all([
    listAttendance(scope, from, until) as Promise<E[]>,
    timeReport(scope, from, until),
  ]);
  const worked = rep.reduce((n, r) => n + r.workedMin, 0);
  return (
    <div className="stack">
      <h1>کارکرد من</h1>
      <section className="card pad">
        <b>۳۰ روز گذشته: {faDuration(worked)}</b>
        <p className="sub">رکورد باز (بدون خروج) در جمع حساب نمی‌شود تا اصلاح شود.</p>
      </section>
      {entries.map((e) => {
        const pend = e.corrections?.some((k) => k.state === "pending");
        return (
          <Link
            key={e.id}
            href={`/me/attendance/${e.id}`}
            className="card pad between"
            style={{ textDecoration: "none", color: "inherit" }}
          >
            <span>
              <b>{faDateTime(e.started, scope.zone)}</b> تا {e.ended ? faTime(e.ended, scope.zone) : "—"}
              <br />
              <small>{e.netSec != null ? `خالص ${faDuration(e.netSec / 60)}` : "خروج ثبت نشده"}</small>
            </span>
            {pend ? (
              <span className="badge blue">اصلاح در انتظار</span>
            ) : e.approvedAt ? (
              <span className="badge green">تأییدشده</span>
            ) : !e.ended ? (
              <span className="badge orange">نیاز به اصلاح</span>
            ) : (
              <span className="badge gray">ثبت شده</span>
            )}
          </Link>
        );
      })}
      {entries.length === 0 && <p className="empty">رکوردی در ۳۰ روز گذشته ندارید.</p>}
    </div>
  );
}
