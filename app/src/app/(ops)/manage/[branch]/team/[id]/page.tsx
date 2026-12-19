import { notFound } from "next/navigation";
import Link from "next/link";
import { pageScope } from "@/ui/server/page";
import { isUuid } from "@/shared/server/authorize";
import { listTeam, listSkills } from "@/modules/workforce/service";
import { memberPeriods } from "@/modules/availability/service";
import { RuleList, PeriodSummary, type Period } from "@/ui/server/rules";
import { initials, toneFor } from "@/ui/format";
import { MemberForm } from "./member-form";

export const metadata = { title: "پروندهٔ عضو" };

export default async function MemberPage({ params }: { params: Promise<{ branch: string; id: string }> }) {
  const { branch, id } = await params;
  if (!isUuid(id)) notFound();
  const { scope } = await pageScope(branch, "manager");
  const team = (await listTeam(scope)) as {
    id: string;
    name: string;
    email: string;
    role: string;
    rev: number;
    active: boolean;
    targetMin: number;
    maxMin: number;
    restMin: number;
    permissions: string[];
    skills: { id: string }[];
  }[];
  const m = team.find((x) => x.id === id);
  if (!m) notFound();
  const skills = (await listSkills(scope)) as { id: string; name: string }[];
  const periods = (await memberPeriods(scope, id)) as Period[];
  return (
    <>
      <div className="title">
        <Link className="btn link" href={`/manage/${branch}/team`}>
          ← اعضای تیم
        </Link>
        <div className="person mt">
          <span className={`avatar ${toneFor(m.id)}`}>{initials(m.name)}</span>
          <div>
            <h1>{m.name}</h1>
            <small>
              <bdi>{m.email}</bdi> · {m.role === "manager" ? "مدیر" : "کارمند"}
            </small>
          </div>
        </div>
      </div>
      <div className="cols">
        <section className="card pad">
          <MemberForm
            branch={branch}
            self={id === scope.member}
            member={{
              id: m.id,
              rev: m.rev,
              role: m.role,
              active: m.active,
              targetMin: m.targetMin,
              maxMin: m.maxMin,
              restMin: m.restMin,
              permissions: m.permissions,
              skills: m.skills.map((s) => s.id),
            }}
            skills={skills.map((s) => ({ id: s.id, name: s.name }))}
          />
        </section>
        <section className="card pad stack">
          <h2>تقویم حضور</h2>
          {periods.length === 0 ? (
            <p className="banner warn">
              این عضو دورهٔ امکان حضور ثبت نکرده است؛ در چیدمان همهٔ زمان‌های او بسته حساب می‌شود.
            </p>
          ) : (
            periods.map((p) => (
              <div key={p.id} className="box gray stack-s">
                <PeriodSummary p={p} />
                <RuleList rules={p.rules} />
              </div>
            ))
          )}
        </section>
      </div>
    </>
  );
}
