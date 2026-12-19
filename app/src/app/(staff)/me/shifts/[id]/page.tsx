import { notFound } from "next/navigation";
import Link from "next/link";
import { staffScope } from "@/ui/server/staff";
import { myShift } from "@/modules/reporting/dashboard";
import { isUuid } from "@/shared/server/authorize";
import { faDay, faTime, faDigits } from "@/ui/format";
import { LeaveForm } from "../../leaves/leave-form";

export const metadata = { title: "جزئیات شیفت" };

export default async function ShiftDetail({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!isUuid(id)) notFound();
  const { scope } = await staffScope();
  const s = (await myShift(scope, id)) as
    | {
        id: string;
        start: string;
        end: string;
        label: string;
        skill: string;
        day: string;
        breakMin: number;
        started: boolean;
        mine: boolean;
      }
    | undefined;
  if (!s) notFound();
  return (
    <div className="stack">
      <Link className="btn link" href="/me/shifts">
        ← برنامهٔ من
      </Link>
      <section className="card pad stack-s">
        <h1>
          {faDay(s.day, { weekday: true })} · {s.label}
        </h1>
        <p>
          {faTime(s.start, scope.zone)} تا {faTime(s.end, scope.zone)} · {s.skill}
        </p>
        <p className="sub">
          استراحت {faDigits(s.breakMin)} دقیقه · ثبت ورود از یک ساعت پیش از شروع ممکن است.
        </p>
      </section>
      {s.mine && !s.started && (
        <section className="card pad">
          <h2>درخواست مرخصی برای این شیفت</h2>
          <LeaveForm
            branch={scope.branch}
            zone={scope.zone}
            start={new Date(s.start).toISOString()}
            end={new Date(s.end).toISOString()}
          />
        </section>
      )}
    </div>
  );
}
