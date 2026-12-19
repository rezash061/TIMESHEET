import { notFound } from "next/navigation";
import Link from "next/link";
import { staffScope } from "@/ui/server/staff";
import { myOffers } from "@/modules/reporting/dashboard";
import { isUuid } from "@/shared/server/authorize";
import { faDay, faTime, faDateTime, faDigits, faHours } from "@/ui/format";
import { localDate } from "@/shared/time/zone";
import { OfferReply } from "./reply";

export const metadata = { title: "پیشنهاد شیفت" };

type O = {
  id: string;
  state: string;
  expires: string;
  start: string;
  end: string;
  skill: string;
  label: string;
  breakMin: number;
  weekMin: number;
};

export default async function Offer({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!isUuid(id)) notFound();
  const { scope } = await staffScope();
  const o = ((await myOffers(scope)) as O[]).find((x) => x.id === id);
  if (!o) notFound();
  const live = o.state === "pending" && new Date(o.expires) > new Date();
  const dur = (new Date(o.end).getTime() - new Date(o.start).getTime()) / 60000 - o.breakMin;
  return (
    <div className="stack">
      <Link className="btn link" href="/me/offers">
        ← پیشنهادها
      </Link>
      <section className="card pad stack-s">
        <h1>
          {faDay(localDate(new Date(o.start), scope.zone), { weekday: true })} · {o.label}
        </h1>
        <p>
          {faTime(o.start, scope.zone)} تا {faTime(o.end, scope.zone)} · {o.skill} · استراحت{" "}
          {faDigits(o.breakMin)} دقیقه
        </p>
        <p className="sub">ساعات این هفتهٔ شما پس از پذیرش: {faHours(Number(o.weekMin) + dur)} ساعت</p>
        <p className={`banner ${live ? "info" : "warn"}`}>
          {live
            ? `مهلت پاسخ تا ${faDateTime(o.expires, scope.zone)}. اولین پذیرش معتبر جایگاه را پر می‌کند.`
            : "این پیشنهاد دیگر فعال نیست."}
        </p>
        {live && <OfferReply branch={scope.branch} id={o.id} />}
      </section>
    </div>
  );
}
