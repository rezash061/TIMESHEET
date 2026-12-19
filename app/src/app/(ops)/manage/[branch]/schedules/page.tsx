import Link from "next/link";
import { pageScope, load } from "@/ui/server/page";
import { weekReadiness } from "@/modules/reporting/dashboard";
import { addDays, todayIn, weekStartOf } from "@/shared/time/zone";
import { faDay, faDigits, faDateTime, SCHEDULE_STATE_FA, STATUS_FA } from "@/ui/format";
import { Icon } from "@/ui/icons";
import { GenerateButton, RemindButton } from "./actions";

export const metadata = { title: "آمادگی هفته" };

type Version = {
  id: string;
  state: string;
  version: number;
  status: string;
  slots: number;
  filled: number;
  createdAt: string;
  publishedAt: string | null;
  inputRev: number;
};

export default async function Schedules({
  params,
  searchParams,
}: {
  params: Promise<{ branch: string }>;
  searchParams: Promise<{ week?: string }>;
}) {
  const { branch } = await params;
  const { scope } = await pageScope(branch, "manager");
  const base = `/manage/${branch}`;
  const thisWeek = weekStartOf(todayIn(scope.zone), scope.policy.weekStart);
  const sp = await searchParams;
  const week =
    sp.week && /^\d{4}-\d{2}-\d{2}$/.test(sp.week) ? weekStartOf(sp.week, scope.policy.weekStart) : thisWeek;
  const r = await load(weekReadiness(scope, week));
  const versions = r.versions as Version[];
  const published = versions.find((v) => v.state === "published");
  const latestDraft = versions.find((v) => v.state === "draft");
  const runningJob = (r.jobs as { id: string; state: string }[]).find(
    (j) => j.state === "queued" || j.state === "running",
  );
  const weeks = [-1, 0, 1, 2].map((k) => addDays(thisWeek, 7 * k));
  return (
    <>
      <div className="between title">
        <div>
          <h1>برنامهٔ شیفت‌ها</h1>
          <p>
            {faDay(week)} تا {faDay(addDays(week, 6), { year: true })} · {scope.branchName}
          </p>
        </div>
        <div className="row wrap">
          <Link className="btn outline" href={`${base}/calendar/templates`}>
            الگوی شیفت
          </Link>
          <Link className="btn outline" href={`${base}/calendar/exceptions`}>
            استثناهای تقویم
          </Link>
        </div>
      </div>
      <nav className="tabs" aria-label="انتخاب هفته">
        {weeks.map((w) => (
          <Link
            key={w}
            className={`btn ${w === week ? "on" : ""}`}
            aria-current={w === week ? "page" : undefined}
            href={`?week=${w}`}
          >
            {w === thisWeek
              ? "این هفته"
              : w === addDays(thisWeek, 7)
                ? "هفتهٔ بعد"
                : w < thisWeek
                  ? "هفتهٔ قبل"
                  : faDay(w)}
          </Link>
        ))}
      </nav>
      <div className="cols mt">
        <section className="card" aria-labelledby="ready">
          <div className="panelhead between">
            <h2 id="ready">آمادگی هفته</h2>
            {r.error ? (
              <span className="badge rose">نیاز به اصلاح</span>
            ) : (
              <span className="badge green">آمادهٔ ساخت</span>
            )}
          </div>
          <div className="pad stack">
            {r.error ? (
              <p className="banner err">{r.error}</p>
            ) : r.needed === 0 ? (
              <div className="banner warn">
                برای این هفته جایگاهی تعریف نشده است. ابتدا{" "}
                <Link href={`${base}/calendar/templates`}>الگوی شیفت</Link> را تعریف کنید.
              </div>
            ) : (
              <div className="summary" style={{ border: 0, padding: 0 }}>
                <span>
                  <strong>{faDigits(r.needed)}</strong> جایگاه موردنیاز
                </span>
                {published && (
                  <span>
                    <strong>{faDigits(published.filled)}</strong> پرشده در نسخهٔ منتشرشده
                  </span>
                )}
              </div>
            )}
            {(r.warnings as { text?: string; message?: string }[]).map((w, i) => (
              <p key={i} className="banner warn">
                {w.text ?? w.message ?? String(w)}
              </p>
            ))}
            {runningJob ? (
              <Link className="btn primary big" href={`${base}/schedules/jobs/${runningJob.id}`}>
                <Icon name="auto" /> مشاهدهٔ محاسبهٔ در جریان
              </Link>
            ) : (
              <GenerateButton
                branch={branch}
                week={week}
                base={published?.id}
                disabled={!!r.error || r.needed === 0}
              />
            )}
            <p className="sub">
              چیدمان خودکار ابتدا کمبود را کم می‌کند، سپس تغییر نسبت به نسخهٔ جاری، فاصله از ساعت هدف، چرخش
              نوبت‌های سخت، ترجیح و قدمت را بهینه می‌کند. نتیجه پیش‌نویس است و تا انتشار، به کارکنان چیزی
              ارسال نمی‌شود.
            </p>
          </div>
        </section>
        <section className="card" aria-labelledby="miss">
          <div className="panelhead between">
            <h2 id="miss">امکان حضور ثبت‌نشده</h2>
            <span className={`badge ${r.missing.length ? "orange" : "green"}`}>
              {faDigits(r.missing.length)} نفر
            </span>
          </div>
          <div className="pad">
            {r.missing.length === 0 ? (
              <p className="box green">همهٔ اعضا برای هفتهٔ بعد امکان حضور تأییدشده دارند.</p>
            ) : (
              <>
                <ul className="plain">
                  {r.missing.map((m) => (
                    <li key={m.id} className="between task">
                      <b>{m.name}</b>
                      <small className="sub">
                        {m.until ? `اعتبار تا ${faDay(m.until)}` : "بدون دورهٔ تأییدشده"}
                      </small>
                    </li>
                  ))}
                </ul>
                <p className="sub">در چیدمان، زمانِ بدون پاسخ «بسته» حساب می‌شود.</p>
                <RemindButton branch={branch} members={r.missing.map((m) => m.id)} />
              </>
            )}
          </div>
        </section>
      </div>
      <section className="card" aria-labelledby="ver">
        <div className="panelhead">
          <h2 id="ver">نسخه‌ها</h2>
        </div>
        {versions.length === 0 ? (
          <p className="empty">هنوز برنامه‌ای برای این هفته ساخته نشده است.</p>
        ) : (
          <div className="tablewrap">
            <table className="t">
              <thead>
                <tr>
                  <th>نسخه</th>
                  <th>وضعیت</th>
                  <th>پوشش</th>
                  <th>نتیجهٔ محاسبه</th>
                  <th>زمان</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {versions.map((v) => (
                  <tr key={v.id}>
                    <td>{faDigits(v.version)}</td>
                    <td>
                      <span className={`badge ${SCHEDULE_STATE_FA[v.state][1]}`}>
                        {SCHEDULE_STATE_FA[v.state][0]}
                      </span>
                      {v.inputRev !== r.inputRev && v.state === "draft" && (
                        <span className="badge gray">داده‌ها تغییر کرده</span>
                      )}
                    </td>
                    <td className="nowrap">
                      {faDigits(v.filled)} از {faDigits(v.slots)}
                    </td>
                    <td>{v.status === "manual" ? "ویرایش دستی" : (STATUS_FA[v.status] ?? v.status)}</td>
                    <td className="nowrap">{faDateTime(v.publishedAt ?? v.createdAt, scope.zone)}</td>
                    <td>
                      <Link className="btn link" href={`${base}/schedules/${v.id}`}>
                        {v.state === "draft" ? "بررسی و ویرایش" : "مشاهده"}
                      </Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {latestDraft && (
          <div className="pad">
            <Link className="btn primary" href={`${base}/schedules/${latestDraft.id}`}>
              ادامهٔ پیش‌نویس {faDigits(latestDraft.version)}
            </Link>
          </div>
        )}
      </section>
    </>
  );
}
