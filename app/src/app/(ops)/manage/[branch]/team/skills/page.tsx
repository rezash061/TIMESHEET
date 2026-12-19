import Link from "next/link";
import { pageScope } from "@/ui/server/page";
import { listSkills } from "@/modules/workforce/service";
import { faDigits } from "@/ui/format";
import { SkillForm } from "./skill-form";

export const metadata = { title: "مهارت‌ها" };

export default async function Skills({ params }: { params: Promise<{ branch: string }> }) {
  const { branch } = await params;
  const { scope } = await pageScope(branch, "manager");
  const skills = (await listSkills(scope)) as { id: string; name: string; members: number }[];
  return (
    <>
      <div className="title">
        <Link className="btn link" href={`/manage/${branch}/team`}>
          ← اعضای تیم
        </Link>
        <h1>مهارت‌ها</h1>
      </div>
      <section className="card pad stack readable">
        <SkillForm branch={branch} />
        {skills.length === 0 ? (
          <p className="empty">هنوز مهارتی تعریف نشده است.</p>
        ) : (
          <ul className="plain">
            {skills.map((s) => (
              <li key={s.id} className="between task">
                <b>{s.name}</b>
                <span className="badge gray">{faDigits(s.members)} نفر</span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </>
  );
}
