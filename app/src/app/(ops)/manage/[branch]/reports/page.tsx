import Link from "next/link";
import { pageScope } from "@/ui/server/page";
import { salesReport } from "@/modules/payments/service";
import { timeReport } from "@/modules/attendance/service";
import { addDays, todayIn } from "@/shared/time/zone";
import { faDay, faDigits, faDuration, toman } from "@/ui/format";

export const metadata = { title: "گزارش دوره" };

export default async function Reports({
  params,
  searchParams,
}: {
  params: Promise<{ branch: string }>;
  searchParams: Promise<{ from?: string; until?: string }>;
}) {
  const { branch } = await params;
  const sp = await searchParams;
  const { scope } = await pageScope(branch, "manager");
  const re = /^\d{4}-\d{2}-\d{2}$/;
  const until = sp.until && re.test(sp.until) ? sp.until : addDays(todayIn(scope.zone), 1);
  const from = sp.from && re.test(sp.from) ? sp.from : addDays(until, -7);
  const [sales, time] = await Promise.all([salesReport(scope, from, until), timeReport(scope, from, until)]);
  const people = new Map<string, { name: string; worked: number; scheduled: number; late: number }>();
  for (const r of time) {
    const t = people.get(r.person) ?? { name: r.name, worked: 0, scheduled: 0, late: 0 };
    t.worked += r.workedMin;
    t.scheduled += r.scheduledMin;
    t.late += r.lateMin;
    people.set(r.person, t);
  }
  const csv = `/api/v1/branches/${branch}/reports`;
  return (
    <>
      <div className="between title">
        <div>
          <h1>گزارش دوره</h1>
          <p>
            {faDay(from)} تا {faDay(addDays(until, -1), { year: true })} · روز کاری با مرز{" "}
            {faDigits(Math.floor(scope.policy.cutoffMin / 60))} بامداد
          </p>
        </div>
        <form className="row wrap" method="get">
          <label className="row">
            از <input type="date" name="from" className="input" defaultValue={from} />
          </label>
          <label className="row">
            تا <input type="date" name="until" className="input" defaultValue={until} />
          </label>
          <button className="btn outline">نمایش</button>
        </form>
      </div>
      <div className="stats">
        <section className="card stat">
          <div className="metric">فروش موفق</div>
          <div className="bignum">{toman(sales.totals.paid)}</div>
        </section>
        <section className="card stat">
          <div className="metric">استرداد تأییدشده</div>
          <div className="bignum">{toman(sales.totals.refunded)}</div>
        </section>
        <section className="card stat">
          <div className="metric">خالص</div>
          <div className="bignum">{toman(sales.totals.net)}</div>
        </section>
        <section className="card stat">
          <div className="metric">پرداخت نامشخص</div>
          <div className="bignum">{faDigits(sales.pending.n)}</div>
          <small>
            <Link href={`/manage/${branch}/reports/reconciliation`}>تطبیق</Link>
          </small>
        </section>
      </div>
      <div className="cols">
        <section className="card">
          <div className="panelhead between">
            <h2>فروش روزانه</h2>
            <a className="btn link" href={`${csv}/sales.csv?from=${from}&until=${until}`} download>
              CSV
            </a>
          </div>
          <div className="tablewrap">
            <table className="t">
              <thead>
                <tr>
                  <th>روز کاری</th>
                  <th>پرداخت موفق</th>
                  <th>استرداد</th>
                  <th>خالص</th>
                </tr>
              </thead>
              <tbody>
                {sales.days.map((d) => (
                  <tr key={d.day}>
                    <td>{faDay(d.day, { weekday: true })}</td>
                    <td>
                      {toman(d.paid)} ({faDigits(d.paidCount)})
                    </td>
                    <td>{d.refunded ? toman(d.refunded) : "—"}</td>
                    <td>{toman(d.net)}</td>
                  </tr>
                ))}
                {sales.days.length === 0 && (
                  <tr>
                    <td colSpan={4} className="empty">
                      فروشی در این دوره نیست.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </section>
        <section className="card">
          <div className="panelhead between">
            <h2>کارکرد</h2>
            <a className="btn link" href={`${csv}/time.csv?from=${from}&until=${until}`} download>
              CSV
            </a>
          </div>
          <ul className="plain pad">
            {[...people.entries()].map(([id, p]) => (
              <li key={id} className="between task">
                <b>{p.name}</b>
                <small>
                  {faDuration(p.worked)} از {faDuration(p.scheduled)}
                  {p.late > 0 && ` · تأخیر ${faDuration(p.late)}`}
                </small>
              </li>
            ))}
          </ul>
        </section>
      </div>
    </>
  );
}
