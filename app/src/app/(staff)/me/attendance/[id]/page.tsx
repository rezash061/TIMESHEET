import { notFound } from "next/navigation";
import Link from "next/link";
import { staffScope } from "@/ui/server/staff";
import { listAttendance } from "@/modules/attendance/service";
import { isUuid } from "@/shared/server/authorize";
import { addDays, todayIn } from "@/shared/time/zone";
import { faDateTime, faTime, LEAVE_STATE_FA } from "@/ui/format";
import { CorrectionForm } from "./correction-form";

export const metadata = { title: "اصلاح کارکرد" };

type E = {
  id: string;
  started: string;
  ended: string | null;
  shiftStart: string | null;
  shiftEnd: string | null;
  corrections:
    | {
        id: string;
        state: string;
        reason: string;
        proposed: { started: string; ended: string };
        note: string | null;
      }[]
    | null;
};

export default async function Correction({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!isUuid(id)) notFound();
  const { scope } = await staffScope();
  const until = addDays(todayIn(scope.zone), 1);
  const e = ((await listAttendance(scope, addDays(until, -60), until)) as E[]).find((x) => x.id === id);
  if (!e) notFound();
  const pending = e.corrections?.some((k) => k.state === "pending");
  return (
    <div className="stack">
      <Link className="btn link" href="/me/attendance">
        ← کارکرد من
      </Link>
      <section className="card pad stack-s">
        <h1>اصلاح کارکرد</h1>
        <p>
          ورود: {faDateTime(e.started, scope.zone)} · خروج:{" "}
          {e.ended ? faTime(e.ended, scope.zone) : "ثبت نشده"}
        </p>
        {e.shiftStart && (
          <p className="sub">
            شیفت برنامه: {faTime(e.shiftStart, scope.zone)} تا {faTime(e.shiftEnd!, scope.zone)}
          </p>
        )}
      </section>
      {(e.corrections ?? []).map((k) => (
        <section key={k.id} className="card pad">
          <div className="between">
            <b>درخواست اصلاح</b>
            <span className={`badge ${LEAVE_STATE_FA[k.state]?.[1]}`}>{LEAVE_STATE_FA[k.state]?.[0]}</span>
          </div>
          <small>
            {faDateTime(k.proposed.started, scope.zone)} تا {faTime(k.proposed.ended, scope.zone)} ·{" "}
            {k.reason}
          </small>
          {k.note && <p className="sub">پاسخ مدیر: {k.note}</p>}
        </section>
      ))}
      {!pending && (
        <section className="card pad">
          <CorrectionForm
            branch={scope.branch}
            zone={scope.zone}
            id={e.id}
            started={new Date(e.started).toISOString()}
            ended={
              e.ended
                ? new Date(e.ended).toISOString()
                : e.shiftEnd
                  ? new Date(e.shiftEnd).toISOString()
                  : null
            }
          />
        </section>
      )}
    </div>
  );
}
