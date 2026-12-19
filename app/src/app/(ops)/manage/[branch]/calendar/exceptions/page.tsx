import { pageScope } from "@/ui/server/page";
import { listExceptions, listSkills } from "@/modules/workforce/service";
import { addDays, todayIn, weekStartOf } from "@/shared/time/zone";
import { WEEKDAYS, faDay, faDigits } from "@/ui/format";
import { ExceptionForm, DeleteException } from "./form";

export const metadata = { title: "استثناهای تقویم" };

const KIND: Record<string, [string, string]> = {
  closed: ["تعطیل", "rose"],
  reopen: ["بازگشایی", "green"],
  extra: ["شیفت اضافه", "purple"],
  replace: ["جایگزینی روز", "blue"],
};

export default async function Exceptions({
  params,
  searchParams,
}: {
  params: Promise<{ branch: string }>;
  searchParams: Promise<{ from?: string }>;
}) {
  const { branch } = await params;
  const sp = await searchParams;
  const { scope } = await pageScope(branch, "manager");
  const today = todayIn(scope.zone);
  const from =
    sp.from && /^\d{4}-\d{2}-\d{2}$/.test(sp.from)
      ? weekStartOf(sp.from, scope.policy.weekStart)
      : weekStartOf(today, scope.policy.weekStart);
  const until = addDays(from, 35);
  const [ex, skills] = await Promise.all([
    listExceptions(scope, from, until),
    listSkills(scope) as Promise<{ id: string; name: string }[]>,
  ]);
  const days = Array.from({ length: 35 }, (_, i) => addDays(from, i));
  return (
    <>
      <div className="between title">
        <div>
          <h1>استثناهای تقویم</h1>
          <p>
            {faDay(from)} تا {faDay(addDays(until, -1), { year: true })}
          </p>
        </div>
        <div className="row">
          <a className="btn outline" href={`?from=${addDays(from, -35)}`}>
            قبلی
          </a>
          <a className="btn outline" href={`?from=${addDays(from, 35)}`}>
            بعدی
          </a>
          <ExceptionForm
            branch={branch}
            skills={skills.map((s) => ({ id: s.id, name: s.name }))}
            today={today}
          />
        </div>
      </div>
      <section className="card tablewrap">
        <table className="week" style={{ minWidth: 700 }}>
          <thead>
            <tr>
              {WEEKDAYS.map((d) => (
                <th key={d} scope="col">
                  <b>{d}</b>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {[0, 1, 2, 3, 4].map((w) => (
              <tr key={w}>
                {days.slice(w * 7, w * 7 + 7).map((d) => {
                  const evs = ex.filter((e) => e.day === d);
                  return (
                    <td key={d} style={{ height: 92, background: d === today ? "#f1f8f3" : undefined }}>
                      <small className="sub">{faDay(d)}</small>
                      <div className="stack-s">
                        {evs.map((e) => (
                          <div
                            key={e.id}
                            className={`badge ${KIND[e.kind][1]}`}
                            style={{ whiteSpace: "normal" }}
                          >
                            {KIND[e.kind][0]}
                            {e.startsText && ` ${faDigits(e.startsText)}–${faDigits(e.endsText ?? "")}`}
                            <DeleteException branch={branch} id={e.id} />
                          </div>
                        ))}
                      </div>
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </section>
    </>
  );
}
