import { staffScope } from "@/ui/server/staff";
import { listLeaves } from "@/modules/scheduling/application/leave";
import { faDateTime, LEAVE_STATE_FA } from "@/ui/format";
import { LeaveForm } from "./leave-form";
import { CancelLeave } from "./cancel";

export const metadata = { title: "مرخصی‌های من" };

type L = { id: string; state: string; start: string; end: string; reason: string | null; impact: number };

export default async function MyLeaves() {
  const { scope } = await staffScope();
  const leaves = (await listLeaves(scope, true)) as L[];
  return (
    <div className="stack">
      <h1>مرخصی‌های من</h1>
      <section className="card pad stack-s">
        {leaves.length === 0 && <p className="sub">درخواستی ثبت نکرده‌اید.</p>}
        {leaves.map((l) => (
          <div key={l.id} className="task stack-s">
            <div className="between">
              <span>
                {faDateTime(l.start, scope.zone)} تا {faDateTime(l.end, scope.zone)}
              </span>
              <span className={`badge ${LEAVE_STATE_FA[l.state][1]}`}>{LEAVE_STATE_FA[l.state][0]}</span>
            </div>
            {l.reason && <small className="sub">{l.reason}</small>}
            {l.state === "pending" && <CancelLeave branch={scope.branch} id={l.id} />}
          </div>
        ))}
      </section>
      <section className="card pad">
        <h2>درخواست تازه</h2>
        <LeaveForm branch={scope.branch} zone={scope.zone} />
      </section>
    </div>
  );
}
