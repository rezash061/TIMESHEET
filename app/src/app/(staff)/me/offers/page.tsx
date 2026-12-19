import Link from "next/link";
import { staffScope } from "@/ui/server/staff";
import { myOffers } from "@/modules/reporting/dashboard";
import { faDay, faTime } from "@/ui/format";
import { localDate } from "@/shared/time/zone";

export const metadata = { title: "پیشنهادهای شیفت" };

type O = {
  id: string;
  state: string;
  expires: string;
  start: string;
  end: string;
  skill: string;
  label: string;
};
const FA: Record<string, [string, string]> = {
  pending: ["منتظر پاسخ شما", "orange"],
  accepted: ["پذیرفتید", "green"],
  declined: ["رد کردید", "gray"],
  expired: ["منقضی", "gray"],
  superseded: ["پر شد", "gray"],
};

export default async function Offers() {
  const { scope } = await staffScope();
  const offers = (await myOffers(scope)) as O[];
  return (
    <div className="stack">
      <h1>پیشنهادهای شیفت</h1>
      {offers.length === 0 && <p className="empty">پیشنهادی ندارید.</p>}
      {offers.map((o) => (
        <Link
          key={o.id}
          href={`/me/offers/${o.id}`}
          className="card pad between"
          style={{ textDecoration: "none", color: "inherit" }}
        >
          <span>
            <b>{faDay(localDate(new Date(o.start), scope.zone), { weekday: true })}</b> · {o.skill}
            <br />
            <small>
              {faTime(o.start, scope.zone)} تا {faTime(o.end, scope.zone)}
            </small>
          </span>
          <span className={`badge ${FA[o.state]?.[1]}`}>
            {new Date(o.expires) < new Date() && o.state === "pending" ? "منقضی" : FA[o.state]?.[0]}
          </span>
        </Link>
      ))}
    </div>
  );
}
