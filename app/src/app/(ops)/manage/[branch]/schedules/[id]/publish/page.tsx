import Link from "next/link";
import { notFound } from "next/navigation";
import { pageScope, load } from "@/ui/server/page";
import { publishReview } from "@/modules/scheduling/application/review";
import { isUuid } from "@/shared/server/authorize";
import { q, pool } from "@/shared/server/db";
import { faDay, faDigits, faTime } from "@/ui/format";
import { PublishForm } from "./publish-form";

export const metadata = { title: "تأیید انتشار" };

export default async function Publish({ params }: { params: Promise<{ branch: string; id: string }> }) {
  const { branch, id } = await params;
  if (!isUuid(id)) notFound();
  const { scope } = await pageScope(branch, "manager");
  const r = await load(publishReview(scope, id));
  const names = new Map(
    (
      await q<{ id: string; name: string }>(
        pool(),
        `SELECT m.id,a.display_name AS name FROM members m JOIN accounts a ON a.id=m.account WHERE m.org=$1 AND m.branch=$2`,
        [scope.org, scope.branch],
      )
    ).map((x) => [x.id, x.name]),
  );
  const base = `/manage/${branch}/schedules/${id}`;
  return (
    <>
      <div className="title">
        <h1>بازبینی انتشار</h1>
        <p>
          نسخهٔ {faDigits(r.schedule.version)} ·{" "}
          {r.current ? "جایگزین نسخهٔ منتشرشدهٔ فعلی" : "اولین انتشار این هفته"}
        </p>
      </div>
      {r.schedule.state !== "draft" && <p className="banner warn">این نسخه دیگر پیش‌نویس نیست.</p>}
      {r.staleWeek && (
        <p className="banner err">
          از زمان ساخت این پیش‌نویس، نسخهٔ دیگری منتشر شده است. پیش‌نویس تازه بسازید.
        </p>
      )}
      {r.staleInput && (
        <p className="banner warn">
          داده‌های ورودی تغییر کرده‌اند؛ انتشار با داده‌های فعلی دوباره اعتبارسنجی می‌شود.
        </p>
      )}
      <div className="cols">
        <section className="card pad stack">
          <div className="summary" style={{ padding: 0, border: 0 }}>
            <span>
              <strong>{faDigits(r.changes.length)}</strong> تغییر نسبت به نسخهٔ جاری
            </span>
            <span>
              <strong>{faDigits(r.affected.length)}</strong> نفر متأثر
            </span>
            <span className={`badge ${r.gaps.length ? "orange" : "green"}`}>
              {r.gaps.length ? `${faDigits(r.gaps.length)} جای خالی` : "پوشش کامل"}
            </span>
          </div>
          {r.violations.length > 0 && (
            <div className="banner err" role="alert">
              <b>تعارض با قیود قطعی؛ انتشار ممکن نیست:</b>
              <ul>
                {r.violations.map((v, i) => (
                  <li key={i}>
                    {names.get((v as { person?: string }).person ?? "") ?? ""} —{" "}
                    {(v as { reason: string }).reason}
                  </li>
                ))}
              </ul>
            </div>
          )}
          {r.changes.length > 0 && (
            <details open>
              <summary>
                <b>تغییرها</b>
              </summary>
              <ul className="plain">
                {r.changes.map((c) => (
                  <li key={c.key} className="task">
                    {c.before ? names.get(c.before) : "خالی"} ← {c.after ? names.get(c.after) : "خالی"}
                  </li>
                ))}
              </ul>
            </details>
          )}
          {r.affected.length > 0 && (
            <p className="sub">
              افراد متأثر: {r.affected.map((p) => names.get(p!) ?? "").join("، ")}. پس از انتشار برای آن‌ها
              اعلان ارسال می‌شود.
            </p>
          )}
        </section>
        <section className="card pad stack">
          <h2>زمان‌های باز</h2>
          {r.gaps.length === 0 ? (
            <p className="box green">همهٔ جایگاه‌ها پر شده‌اند.</p>
          ) : (
            <ul className="plain box orange">
              {r.gaps.map((g) => (
                <li key={g.slot}>
                  {faDay(String(g.day), { weekday: true })} • {g.skill} • {faTime(g.start, scope.zone)} تا{" "}
                  {faTime(g.end, scope.zone)}
                </li>
              ))}
            </ul>
          )}
          <PublishForm
            branch={branch}
            id={id}
            rev={r.schedule.rev}
            gaps={r.gaps.length}
            blocked={r.violations.length > 0 || r.staleWeek || r.schedule.state !== "draft"}
          />
          <Link className="btn link" href={base}>
            بازگشت به چیدمان
          </Link>
        </section>
      </div>
    </>
  );
}
