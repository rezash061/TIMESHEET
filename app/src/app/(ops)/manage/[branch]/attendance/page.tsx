import { pageScope } from "@/ui/server/page";
import { listAttendance, listCorrections, timeReport } from "@/modules/attendance/service";
import { addDays, todayIn, weekStartOf } from "@/shared/time/zone";
import { faDay, faDateTime, faDuration, faTime, faDigits } from "@/ui/format";
import { ApproveEntry, DecideCorrection } from "./actions";

export const metadata = { title: "کارکرد و اصلاحات" };

type Entry = {
  id: string;
  person: string;
  name: string;
  started: string;
  ended: string | null;
  state: string;
  flags: string[];
  approvedAt: string | null;
  rev: number;
  netSec: number | null;
  shiftStart: string | null;
  shiftEnd: string | null;
};
type Corr = {
  id: string;
  state: string;
  reason: string;
  before: { started: string; ended: string | null };
  proposed: { started: string; ended: string };
  name: string;
  rev: number;
  created: string;
};

export default async function Attendance({
  params,
  searchParams,
}: {
  params: Promise<{ branch: string }>;
  searchParams: Promise<{ from?: string }>;
}) {
  const { branch } = await params;
  const sp = await searchParams;
  const { scope } = await pageScope(branch, "manager");
  const z = scope.zone;
  const from =
    sp.from && /^\d{4}-\d{2}-\d{2}$/.test(sp.from)
      ? sp.from
      : weekStartOf(todayIn(z), scope.policy.weekStart);
  const until = addDays(from, 7);
  const [entries, corr, report] = await Promise.all([
    listAttendance(scope, from, until) as Promise<Entry[]>,
    listCorrections(scope, "pending") as Promise<Corr[]>,
    timeReport(scope, from, until),
  ]);
  const totals = new Map<string, { name: string; worked: number; scheduled: number; open: number }>();
  for (const r of report) {
    const t = totals.get(r.person) ?? { name: r.name, worked: 0, scheduled: 0, open: 0 };
    t.worked += r.workedMin;
    t.scheduled += r.scheduledMin;
    if (r.approval === "open") t.open++;
    totals.set(r.person, t);
  }
  return (
    <>
      <div className="between title">
        <div>
          <h1>کارکرد و اصلاحات</h1>
          <p>
            {faDay(from)} تا {faDay(addDays(until, -1), { year: true })} · رکورد باز از جمع ساعت کنار گذاشته
            می‌شود.
          </p>
        </div>
        <div className="row wrap">
          <a className="btn outline" href={`?from=${addDays(from, -7)}`}>
            هفتهٔ قبل
          </a>
          <a className="btn outline" href={`?from=${addDays(from, 7)}`}>
            هفتهٔ بعد
          </a>
          <a
            className="btn primary"
            href={`/api/v1/branches/${branch}/reports/time.csv?from=${from}&until=${until}`}
            download
          >
            خروجی CSV
          </a>
        </div>
      </div>
      {corr.length > 0 && (
        <section className="card mt" aria-labelledby="corr">
          <div className="panelhead between">
            <h2 id="corr">اصلاحات معلق</h2>
            <span className="badge orange">{faDigits(corr.length)}</span>
          </div>
          <div className="pad">
            {corr.map((k) => {
              const min =
                (new Date(k.proposed.ended).getTime() - new Date(k.proposed.started).getTime()) / 60000;
              return (
                <div key={k.id} className="task stack-s">
                  <b>{k.name}</b>
                  <small>
                    ثبت‌شده: ورود {faDateTime(k.before.started, z)} · خروج{" "}
                    {k.before.ended ? faTime(k.before.ended, z) : "ثبت نشده"}
                  </small>
                  <small>
                    پیشنهادی: ورود {faDateTime(k.proposed.started, z)} · خروج {faTime(k.proposed.ended, z)} ·
                    مدت {faDuration(min)}
                  </small>
                  <small className="sub">علت: {k.reason}</small>
                  <DecideCorrection branch={branch} id={k.id} rev={k.rev} />
                </div>
              );
            })}
          </div>
        </section>
      )}
      <section className="card mt" aria-labelledby="sum">
        <div className="panelhead">
          <h2 id="sum">جمع هفته</h2>
        </div>
        <div className="tablewrap">
          <table className="t">
            <thead>
              <tr>
                <th>عضو</th>
                <th>برنامه</th>
                <th>کارکرد</th>
                <th>اختلاف</th>
                <th>رکورد باز</th>
              </tr>
            </thead>
            <tbody>
              {[...totals.entries()].map(([id, t]) => (
                <tr key={id}>
                  <td>{t.name}</td>
                  <td>{faDuration(t.scheduled)}</td>
                  <td>{faDuration(t.worked)}</td>
                  <td>{faDuration(t.worked - t.scheduled)}</td>
                  <td>{t.open ? <span className="badge orange">{faDigits(t.open)}</span> : "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
      <section className="card mt" aria-labelledby="ent">
        <div className="panelhead">
          <h2 id="ent">رکوردها</h2>
        </div>
        {entries.length === 0 ? (
          <p className="empty">در این هفته رکوردی ثبت نشده است.</p>
        ) : (
          <div className="tablewrap">
            <table className="t">
              <thead>
                <tr>
                  <th>عضو</th>
                  <th>برنامه</th>
                  <th>ورود</th>
                  <th>خروج</th>
                  <th>خالص</th>
                  <th>وضعیت</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {entries.map((e) => (
                  <tr key={e.id}>
                    <td>{e.name}</td>
                    <td>
                      {e.shiftStart
                        ? `${faTime(e.shiftStart, z)}–${faTime(e.shiftEnd!, z)}`
                        : "خارج از برنامه"}
                    </td>
                    <td>{faDateTime(e.started, z)}</td>
                    <td>{e.ended ? faTime(e.ended, z) : <span className="badge orange">ثبت نشده</span>}</td>
                    <td>{e.netSec != null ? faDuration(e.netSec / 60) : "—"}</td>
                    <td>
                      {e.approvedAt ? (
                        <span className="badge green">تأییدشده</span>
                      ) : e.ended ? (
                        <span className="badge gray">در انتظار تأیید</span>
                      ) : (
                        <span className="badge orange">باز</span>
                      )}
                      {e.flags.includes("missing_out") && <span className="badge rose">خروج فراموش‌شده</span>}
                    </td>
                    <td>
                      {!e.approvedAt && e.ended && <ApproveEntry branch={branch} id={e.id} rev={e.rev} />}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </>
  );
}
