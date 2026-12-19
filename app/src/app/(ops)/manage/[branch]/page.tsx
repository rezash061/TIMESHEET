import Link from "next/link";
import { pageScope, load } from "@/ui/server/page";
import { managerToday } from "@/modules/reporting/dashboard";
import { localDate, localMinute } from "@/shared/time/zone";
import { Icon, Ic, type IconName } from "@/ui/icons";
import { faDigits, faTime, faDay, toman, ORDER_STATE_FA, initials, toneFor } from "@/ui/format";
import { Refresher } from "@/ui/client/kit";

export const metadata = { title: "امروز" };

const SPARK = ["#20865e", "#427ab7", "#c47a27", "#8766c4"];
function Spark({ i, values }: { i: number; values: number[] }) {
  const max = Math.max(1, ...values);
  const pts = values
    .map((v, k) => `${(k * 96) / Math.max(1, values.length - 1)},${38 - (v / max) * 32}`)
    .join(" ");
  return (
    <svg className="spark" viewBox="0 0 96 44" aria-hidden="true" preserveAspectRatio="none">
      <defs>
        <linearGradient id={`l${i}`} x2="0" y2="1">
          <stop stopColor={SPARK[i]} stopOpacity=".2" />
          <stop offset="1" stopColor={SPARK[i]} stopOpacity="0" />
        </linearGradient>
      </defs>
      <polygon points={`0,44 ${pts} 96,44`} fill={`url(#l${i})`} />
      <polyline points={pts} stroke={SPARK[i]} strokeWidth="2.3" fill="none" strokeLinejoin="round" />
    </svg>
  );
}

export default async function Today({ params }: { params: Promise<{ branch: string }> }) {
  const { branch } = await params;
  const { scope } = await pageScope(branch, "manager");
  const d = await load(managerToday(scope));
  const base = `/manage/${branch}`;
  const z = scope.zone;
  const c = d.counts;
  const present = new Set(d.shifts.filter((s) => s.present).map((s) => s.person)).size;
  const onNow = d.shifts.filter((s) => new Date(s.start) <= new Date() && new Date(s.end) > new Date());
  const cov = d.coverage;
  const pct = cov && cov.total ? Math.round((cov.filled * 100) / cov.total) : 0;

  // timeline range from today's bookings (default 8–22)
  const mins = d.shifts.flatMap((s) => [
    localMinute(new Date(s.start), z),
    localMinute(new Date(s.end), z) || 1440,
  ]);
  let from = 8 * 60,
    to = 22 * 60;
  if (mins.length) {
    from = Math.min(from, Math.floor(Math.min(...mins) / 120) * 120);
    to = Math.max(to, Math.ceil(Math.max(...mins) / 120) * 120);
  }
  const span = Math.max(60, to - from);
  const nowMin = localMinute(new Date(), z);
  const pos = (m: number) => `${(Math.min(Math.max(m - from, 0), span) * 100) / span}%`;
  const ticks: number[] = [];
  for (let h = from; h <= to; h += 120) ticks.push(h / 60);

  const tasks: {
    show: boolean;
    icon: IconName;
    tone: string;
    title: string;
    desc: string;
    href: string;
    action: string;
  }[] = [
    {
      show: d.gapsToday.length > 0,
      icon: "warn",
      tone: "orange",
      title: `${faDigits(d.gapsToday.length)} جایگاه خالی`,
      desc: d.gapsToday[0]
        ? `${d.gapsToday[0].skill} • ${faDay(localDate(new Date(d.gapsToday[0].start), z), { weekday: true })} ${faTime(d.gapsToday[0].start, z)}`
        : "",
      href: d.gapsToday[0] ? `${base}/coverage/${d.gapsToday[0].slot}` : `${base}/schedules`,
      action: "پیشنهاد جایگزینی",
    },
    {
      show: c.pendingLeaves > 0,
      icon: "cal",
      tone: "blue",
      title: `${faDigits(c.pendingLeaves)} درخواست مرخصی`,
      desc: "اثر روی شیفت‌ها را پیش از تصمیم ببینید",
      href: `${base}/leaves`,
      action: "بررسی درخواست",
    },
    {
      show: c.missingOut > 0,
      icon: "clock",
      tone: "purple",
      title: `${faDigits(c.missingOut)} خروج ثبت نشده`,
      desc: "رکورد باز از جمع ساعت کنار گذاشته می‌شود",
      href: `${base}/attendance`,
      action: "بررسی کارکرد",
    },
    {
      show: c.pendingCorrections > 0,
      icon: "clock",
      tone: "purple",
      title: `${faDigits(c.pendingCorrections)} درخواست اصلاح کارکرد`,
      desc: "اصلاح خروج یا ورود فراموش‌شده",
      href: `${base}/attendance`,
      action: "بررسی اصلاح",
    },
    {
      show: c.unclearPayments > 0 || c.attention > 0,
      icon: "cash",
      tone: "orange",
      title: `${faDigits(c.unclearPayments + c.attention)} پرداخت یا سفارش نیازمند بررسی`,
      desc: "نتیجهٔ درگاه را استعلام کنید؛ سفارش پرداخت‌نشده به آشپزخانه نمی‌رود",
      href: `${base}/reports/reconciliation`,
      action: "تطبیق پرداخت",
    },
    {
      show: c.openRefunds > 0,
      icon: "cash",
      tone: "rose",
      title: `${faDigits(c.openRefunds)} استرداد باز`,
      desc: "استرداد پس از ثبت مرجع درگاه بسته می‌شود",
      href: `${base}/reports/reconciliation`,
      action: "پیگیری استرداد",
    },
  ];
  const urgent = tasks.filter((t) => t.show);
  const fresh = c.team <= 1 || c.menus === 0;

  return (
    <>
      <div className="between title">
        <div>
          <h1>امروز در کافه</h1>
          <p>
            {onNow.length ? `${faDigits(onNow.length)} نفر در شیفت جاری` : "اکنون شیفتی در جریان نیست"} ·{" "}
            <Refresher ms={30000} />
          </p>
        </div>
        <Link className="btn primary" href={`${base}/schedules`}>
          <Icon name="cal" />
          برنامهٔ شیفت‌ها
        </Link>
      </div>

      {fresh && (
        <section className="card pad stack" aria-labelledby="start">
          <h2 id="start">شروع کار با شعبهٔ تازه</h2>
          <div className="grid2">
            <div className="box green stack-s">
              <b>مسیر تیم</b>
              <span>مهارت‌ها را بسازید، اعضا را دعوت کنید و الگوی شیفت تعریف کنید.</span>
              <div className="row wrap">
                <Link className="btn outline" href={`${base}/team/skills`}>
                  مهارت‌ها
                </Link>
                <Link className="btn outline" href={`${base}/team`}>
                  دعوت تیم
                </Link>
                <Link className="btn outline" href={`${base}/calendar/templates`}>
                  الگوی شیفت
                </Link>
              </div>
            </div>
            <div className="box blue stack-s">
              <b>مسیر فروش</b>
              <span>منو بسازید، منتشر کنید، میزها و QR را آماده و سفارش‌گیری را فعال کنید.</span>
              <div className="row wrap">
                <Link className="btn outline" href={`${base}/menus`}>
                  ساخت منو
                </Link>
                <Link className="btn outline" href={`${base}/tables`}>
                  میزها و QR
                </Link>
                <Link className="btn outline" href={`${base}/settings`}>
                  فعال‌سازی سفارش
                </Link>
              </div>
            </div>
          </div>
        </section>
      )}

      <div className="stats">
        {[
          {
            t: "فروش امروز",
            n: toman(c.salesToday - c.refundsToday).replace(" تومان", ""),
            u: "تومان",
            h: c.refundsToday ? `پس از ${toman(c.refundsToday)} استرداد` : "پرداخت‌های تأییدشدهٔ درگاه",
            k: "cash" as const,
            tone: "",
          },
          {
            t: "حاضر در شیفت",
            n: faDigits(present),
            u: `از ${faDigits(new Set(onNow.map((s) => s.person)).size)} نفر`,
            h: onNow.length ? "بر اساس ثبت ورود" : "شیفت فعالی نیست",
            k: "team" as const,
            tone: "blue",
          },
          {
            t: "سفارش‌های باز",
            n: faDigits(c.openOrders),
            u: "سفارش",
            h: `${faDigits(c.newOrders)} سفارش جدید`,
            k: "order" as const,
            tone: "orange",
          },
          {
            t: "پوشش هفته",
            n: cov ? `${faDigits(pct)}٪` : "—",
            u: "",
            h: cov
              ? `${faDigits(cov.filled)} از ${faDigits(cov.total)} جایگاه`
              : "برنامه‌ای برای این هفته نیست",
            k: "cal" as const,
            tone: "purple",
          },
        ].map((s, i) => (
          <section key={s.t} className="card stat">
            <div className="metric">
              <Ic name={s.k} tone={s.tone} />
              {s.t}
            </div>
            <div className="bignum">
              {s.n} <small>{s.u}</small>
            </div>
            <small className="sub">{s.h}</small>
            <Spark
              i={i}
              values={
                i === 3 && cov ? [0, cov.filled / 3, cov.filled / 2, cov.filled] : [3, 5, 4, 7, 6, 9, 8, 10]
              }
            />
          </section>
        ))}
      </div>

      <div className="cols">
        <section className="card" aria-labelledby="tl">
          <div className="between panelhead">
            <div className="row">
              <h2 id="tl">شیفت‌های امروز</h2>
              <span className="badge green">
                <i className="dot" /> {faTime(new Date(), z)}
              </span>
            </div>
            <Link className="btn link" href={`${base}/schedules`}>
              نمای هفته <Icon name="left" />
            </Link>
          </div>
          {d.shifts.length === 0 && d.gapsToday.length === 0 ? (
            <p className="empty">برای امروز شیفت منتشرشده‌ای نیست.</p>
          ) : (
            <div className="timeline">
              <div className="axis">
                <span>اعضای تیم</span>
                <div className="axisnums">
                  {ticks.map((h) => (
                    <span key={h}>{faDigits(h % 24)}</span>
                  ))}
                </div>
              </div>
              {d.shifts.map((s) => {
                const a = localMinute(new Date(s.start), z),
                  b = localMinute(new Date(s.end), z) || 1440;
                const bEnd = b <= a ? b + 1440 : b;
                return (
                  <div className="worker" key={s.slot + s.person}>
                    <div className="person">
                      <span className={`avatar ${toneFor(s.person)}`}>{initials(s.name)}</span>
                      <div>
                        <b>{s.name}</b>
                        <small>
                          {s.skill}
                          {s.present ? " • حاضر" : ""}
                        </small>
                      </div>
                    </div>
                    <div className="track">
                      <Link
                        href={`${base}/schedules/${s.schedule}?slot=${s.slot}`}
                        className={`band ${s.present ? "green" : "blue"}`}
                        style={{ right: pos(a), width: `calc(${pos(bEnd)} - ${pos(a)})` }}
                      >
                        {faTime(s.start, z)} تا {faTime(s.end, z)}
                      </Link>
                      {nowMin >= from && nowMin <= to && (
                        <div className="nowline" style={{ right: pos(nowMin) }} />
                      )}
                    </div>
                  </div>
                );
              })}
              {d.gapsToday
                .filter((g) => new Date(g.start).getTime() - new Date(d.fetchedAt).getTime() < 86400000)
                .map((g) => {
                  const a = localMinute(new Date(g.start), z),
                    b0 = localMinute(new Date(g.end), z) || 1440;
                  const b = b0 <= a ? b0 + 1440 : b0;
                  return (
                    <div className="worker" key={g.slot}>
                      <div className="person">
                        <b>جای خالی</b>
                        <small>{g.skill}</small>
                      </div>
                      <div className="track">
                        <Link
                          href={`${base}/coverage/${g.slot}`}
                          className="band gap"
                          style={{ right: pos(a), width: `calc(${pos(b)} - ${pos(a)})` }}
                        >
                          {faTime(g.start, z)} تا {faTime(g.end, z)}
                        </Link>
                      </div>
                    </div>
                  );
                })}
              <div className="row legend">
                <span className="badge green">حاضر</span>
                <span className="badge blue">برنامه‌ریزی‌شده</span>
                <span className="badge orange">جای خالی</span>
              </div>
            </div>
          )}
        </section>
        <section className="card" aria-labelledby="todo">
          <div className="between panelhead">
            <h2 id="todo">نیاز به رسیدگی</h2>
            <span className={`badge ${urgent.length ? "orange" : "green"}`}>
              {faDigits(urgent.length)} مورد
            </span>
          </div>
          <div className="pad">
            {urgent.length === 0 ? (
              <div className="box green">همهٔ موارد بررسی شدند.</div>
            ) : (
              urgent.map((t) => (
                <div className="row task" key={t.title}>
                  <Ic name={t.icon} tone={t.tone} />
                  <div>
                    <b>{t.title}</b>
                    <p className="sub">{t.desc}</p>
                    <Link className="btn link" href={t.href}>
                      {t.action} <Icon name="left" />
                    </Link>
                  </div>
                </div>
              ))
            )}
          </div>
        </section>
      </div>

      <section className="card" aria-labelledby="ro">
        <div className="between panelhead">
          <h2 id="ro">آخرین سفارش‌ها</h2>
          <Link className="btn link" href={`${base}/orders`}>
            مشاهدهٔ صف <Icon name="left" />
          </Link>
        </div>
        {d.recentOrders.length === 0 ? (
          <p className="empty">هنوز سفارشی ثبت نشده است.</p>
        ) : (
          <div className="tablewrap">
            <table className="t">
              <thead>
                <tr>
                  <th>شماره</th>
                  <th>میز</th>
                  <th>اقلام</th>
                  <th>مبلغ (تومان)</th>
                  <th>وضعیت</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {(
                  d.recentOrders as {
                    id: string;
                    number: number;
                    table: string;
                    summary: string;
                    total: number;
                    state: string;
                  }[]
                ).map((o) => (
                  <tr key={o.id}>
                    <td>{faDigits(o.number)}</td>
                    <td>{faDigits(o.table ?? "—")}</td>
                    <td>{o.summary}</td>
                    <td className="tnum">{toman(o.total).replace(" تومان", "")}</td>
                    <td>
                      <span className={`badge ${ORDER_STATE_FA[o.state]?.[1]}`}>
                        {ORDER_STATE_FA[o.state]?.[0]}
                      </span>
                    </td>
                    <td>
                      <Link className="btn link" href={`${base}/orders/${o.id}`}>
                        جزئیات
                      </Link>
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
