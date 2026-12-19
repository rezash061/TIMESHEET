import { pageScope } from "@/ui/server/page";
import { listLeaves } from "@/modules/scheduling/application/leave";
import { q, pool } from "@/shared/server/db";
import { faDateTime, faDigits, LEAVE_STATE_FA, faTime, faDay } from "@/ui/format";
import { LeaveDecision } from "./decision";
import Link from "next/link";

export const metadata = { title: "مرخصی و پوشش" };

type Leave = {
  id: string;
  state: string;
  start: string;
  end: string;
  rev: number;
  reason: string | null;
  person: string;
  name: string;
  impact: number;
};

export default async function Leaves({ params }: { params: Promise<{ branch: string }> }) {
  const { branch } = await params;
  const { scope } = await pageScope(branch, "manager");
  const leaves = (await listLeaves(scope, false)) as Leave[];
  const openSlots = await q<{
    slot: string;
    skill: string;
    start: Date;
    end: Date;
    day: string;
    offers: number;
  }>(
    pool(),
    `SELECT sl.id AS slot,sk.name AS skill,lower(sh.span) AS start,upper(sh.span) AS "end",sh.local_day::text AS day,
            (SELECT count(*)::int FROM offers o WHERE o.org=sl.org AND o.branch=sl.branch AND o.slot=sl.id AND o.state='pending') AS offers
       FROM slots sl JOIN shifts sh ON sh.org=sl.org AND sh.branch=sl.branch AND sh.id=sl.shift JOIN schedules sc ON sc.org=sh.org AND sc.branch=sh.branch AND sc.id=sh.schedule
       JOIN skills sk ON sk.org=sl.org AND sk.branch=sl.branch AND sk.id=sl.skill
      WHERE sl.org=$1 AND sl.branch=$2 AND sc.state='published' AND sl.person IS NULL AND lower(sh.span)>now() ORDER BY lower(sh.span) LIMIT 30`,
    [scope.org, scope.branch],
  );
  const pending = leaves.filter((l) => l.state === "pending");
  const rest = leaves.filter((l) => l.state !== "pending").slice(0, 30);
  return (
    <>
      <div className="title">
        <h1>مرخصی و پوشش</h1>
        <p>
          درخواست‌ها به ترتیب شروع؛ نبود جایگزین مانع تأیید نیست و جایگاه آزادشده در نمای امروز باز می‌ماند.
        </p>
      </div>
      <div className="cols">
        <section className="card">
          <div className="panelhead between">
            <h2>درخواست‌های در انتظار</h2>
            <span className="badge orange">{faDigits(pending.length)}</span>
          </div>
          <div className="pad">
            {pending.length === 0 && <p className="empty">درخواست در انتظاری وجود ندارد.</p>}
            {pending.map((l) => (
              <div key={l.id} className="task stack-s">
                <div className="between">
                  <b>{l.name}</b>
                  <span className={`badge ${l.impact ? "orange" : "gray"}`}>
                    {l.impact ? `${faDigits(l.impact)} شیفت متأثر` : "بدون اثر روی شیفت"}
                  </span>
                </div>
                <small>
                  از {faDateTime(l.start, scope.zone)} تا {faDateTime(l.end, scope.zone)}
                </small>
                {l.reason && <small className="sub">علت: {l.reason}</small>}
                <LeaveDecision branch={branch} id={l.id} rev={l.rev} impact={l.impact} />
              </div>
            ))}
          </div>
        </section>
        <section className="card">
          <div className="panelhead between">
            <h2>جایگاه‌های باز آینده</h2>
            <span className="badge orange">{faDigits(openSlots.length)}</span>
          </div>
          <div className="pad">
            {openSlots.length === 0 && <p className="box green">جایگاه بازی در برنامه‌های منتشرشده نیست.</p>}
            {openSlots.map((s) => (
              <div key={s.slot} className="between task">
                <span>
                  <b>{s.skill}</b>
                  <br />
                  <small>
                    {faDay(s.day, { weekday: true })} {faTime(s.start, scope.zone)} تا{" "}
                    {faTime(s.end, scope.zone)}
                  </small>
                </span>
                <Link className="btn link" href={`/manage/${branch}/coverage/${s.slot}`}>
                  {s.offers ? `${faDigits(s.offers)} پیشنهاد باز` : "پیشنهاد جایگزینی"}
                </Link>
              </div>
            ))}
          </div>
        </section>
      </div>
      <section className="card">
        <div className="panelhead">
          <h2>سابقهٔ درخواست‌ها</h2>
        </div>
        {rest.length === 0 ? (
          <p className="empty">سابقه‌ای نیست.</p>
        ) : (
          <div className="tablewrap">
            <table className="t">
              <thead>
                <tr>
                  <th>عضو</th>
                  <th>بازه</th>
                  <th>وضعیت</th>
                </tr>
              </thead>
              <tbody>
                {rest.map((l) => (
                  <tr key={l.id}>
                    <td>{l.name}</td>
                    <td>
                      {faDateTime(l.start, scope.zone)} تا {faDateTime(l.end, scope.zone)}
                    </td>
                    <td>
                      <span className={`badge ${LEAVE_STATE_FA[l.state][1]}`}>
                        {LEAVE_STATE_FA[l.state][0]}
                      </span>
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
