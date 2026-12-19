import { notFound } from "next/navigation";
import Link from "next/link";
import { pageScope, load } from "@/ui/server/page";
import { isUuid } from "@/shared/server/authorize";
import { candidates } from "@/modules/scheduling/application/review";
import { slotOffers } from "@/modules/scheduling/application/replace";
import { faDay, faDateTime, faTime } from "@/ui/format";
import { OfferForm } from "./offer-form";

export const metadata = { title: "پیشنهاد جایگزینی" };

const OFFER_FA: Record<string, [string, string]> = {
  pending: ["در انتظار پاسخ", "orange"],
  accepted: ["پذیرفت", "green"],
  declined: ["رد کرد", "gray"],
  expired: ["منقضی شد", "gray"],
  superseded: ["بی‌اثر شد", "gray"],
};

export default async function Coverage({ params }: { params: Promise<{ branch: string; slot: string }> }) {
  const { branch, slot } = await params;
  if (!isUuid(slot)) notFound();
  const { scope } = await pageScope(branch, "manager");
  const c = await load(candidates(scope, slot));
  const offers = (await slotOffers(scope, slot)) as {
    id: string;
    state: string;
    expires: string;
    name: string;
    person: string;
  }[];
  const s = c.slot;
  const pending = offers.filter((o) => o.state === "pending" && new Date(o.expires) > new Date());
  const allExpired = offers.length > 0 && pending.length === 0 && !s.person;
  return (
    <>
      <div className="title">
        <h1>پیشنهاد جایگزینی</h1>
        <p>
          {faDay(String(s.day), { weekday: true })} • {s.skill} • {faTime(s.start, scope.zone)} تا{" "}
          {faTime(s.end, scope.zone)}
        </p>
      </div>
      <div className="cols">
        <section className="card pad stack">
          {s.person ? (
            <p className="box green">این جایگاه پر شده است.</p>
          ) : s.scheduleState !== "published" ? (
            <p className="banner warn">
              پیشنهاد فقط برای نسخهٔ منتشرشده ممکن است. این جایگاه را در چیدمان پیش‌نویس پر کنید.
            </p>
          ) : new Date(s.start) <= new Date() ? (
            <p className="banner warn">این شیفت شروع شده است.</p>
          ) : (
            <>
              {allExpired && (
                <p className="banner warn">
                  مهلت پیشنهادهای قبلی تمام شد. گزینه‌های تازه در زیر آمده است؛ دوباره پیشنهاد بدهید.
                </p>
              )}
              <OfferForm
                branch={branch}
                slot={slot}
                ttl={scope.policy.offerTtlMin}
                candidates={c.candidates
                  .filter((x) => x.eligible)
                  .map((x) => ({ id: x.person, name: x.name, after: x.minutesAfter, max: x.max }))}
              />
            </>
          )}
          <Link className="btn link" href={`/manage/${branch}/schedules/${s.schedule}`}>
            مشاهدهٔ برنامهٔ هفته
          </Link>
        </section>
        <section className="card pad stack">
          <h2>نتیجهٔ پیشنهادها</h2>
          {offers.length === 0 ? (
            <p className="empty">هنوز پیشنهادی ارسال نشده است.</p>
          ) : (
            <ul className="plain">
              {offers.map((o) => (
                <li key={o.id} className="between task">
                  <span>
                    <b>{o.name}</b>
                    <br />
                    <small className="sub">مهلت {faDateTime(o.expires, scope.zone)}</small>
                  </span>
                  <span className={`badge ${OFFER_FA[o.state]?.[1]}`}>
                    {OFFER_FA[o.state]?.[0] ?? o.state}
                  </span>
                </li>
              ))}
            </ul>
          )}
          {c.candidates.some((x) => !x.eligible) && (
            <details>
              <summary>افراد غیرمجاز</summary>
              {c.candidates
                .filter((x) => !x.eligible)
                .map((x) => (
                  <div key={x.person} className="between task">
                    {x.name}
                    <small>{x.reasons.map((r) => r.text).join("، ")}</small>
                  </div>
                ))}
            </details>
          )}
        </section>
      </div>
    </>
  );
}
