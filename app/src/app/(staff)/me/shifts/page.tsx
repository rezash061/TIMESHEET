import Link from "next/link";
import { staffScope } from "@/ui/server/staff";
import { myShifts } from "@/modules/reporting/dashboard";
import { addDays, todayIn, weekStartOf } from "@/shared/time/zone";
import { faDay, faTime, faDigits } from "@/ui/format";

export const metadata = { title: "برنامهٔ من" };

type S = {
  id: string;
  start: string;
  end: string;
  label: string;
  skill: string;
  day: string;
  breakMin: number;
  started: boolean;
  leaveState: string | null;
};

export default async function MyShifts() {
  const { scope } = await staffScope();
  const from = weekStartOf(todayIn(scope.zone), scope.policy.weekStart);
  const until = addDays(from, 28);
  const r = await myShifts(scope, from, until);
  const shifts = r.shifts as S[];
  const weeks = [0, 1, 2, 3].map((w) => addDays(from, 7 * w));
  const total = (list: S[]) =>
    list.reduce(
      (n, s) => n + (new Date(s.end).getTime() - new Date(s.start).getTime()) / 60000 - s.breakMin,
      0,
    );
  return (
    <div className="stack">
      <h1>برنامهٔ من</h1>
      {!r.hasPublished && (
        <p className="banner info">برنامهٔ این بازه هنوز منتشر نشده است. پس از انتشار اعلان دریافت می‌کنید.</p>
      )}
      {weeks.map((w) => {
        const list = shifts.filter((s) => s.day >= w && s.day < addDays(w, 7));
        return (
          <section key={w} className="card pad stack-s" aria-label={`هفتهٔ ${faDay(w)}`}>
            <div className="between">
              <h2>
                {faDay(w)} تا {faDay(addDays(w, 6))}
              </h2>
              <small className="sub">{faDigits((total(list) / 60).toFixed(1).replace(".0", ""))} ساعت</small>
            </div>
            {list.length === 0 ? (
              <p className="sub">شیفتی ندارید.</p>
            ) : (
              list.map((s) => (
                <Link
                  key={s.id}
                  href={`/me/shifts/${s.id}`}
                  className="between task"
                  style={{ textDecoration: "none", color: "inherit" }}
                >
                  <span>
                    <b>{faDay(s.day, { weekday: true })}</b> · {s.label}
                    <br />
                    <small>
                      {faTime(s.start, scope.zone)} تا {faTime(s.end, scope.zone)} · {s.skill}
                    </small>
                  </span>
                  {s.leaveState === "pending" ? (
                    <span className="badge orange">مرخصی در انتظار</span>
                  ) : s.started ? (
                    <span className="badge gray">گذشته</span>
                  ) : (
                    <span className="badge green">برنامه‌ریزی‌شده</span>
                  )}
                </Link>
              ))
            )}
          </section>
        );
      })}
    </div>
  );
}
