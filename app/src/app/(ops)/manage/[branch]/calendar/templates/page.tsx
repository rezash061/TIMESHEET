import { pageScope } from "@/ui/server/page";
import { listTemplates, listSkills } from "@/modules/workforce/service";
import { todayIn } from "@/shared/time/zone";
import { WEEKDAYS, faDay, faDigits } from "@/ui/format";
import { TemplateEditor, ArchiveTemplate } from "./editor";

export const metadata = { title: "الگوی شیفت" };

type T = {
  id: string;
  weekday: number;
  validFrom: string;
  validUntil: string | null;
  label: string;
  starts: string;
  ends: string;
  nextDay: boolean;
  breakMin: number;
  rev: number;
  needs: { skill: string; qty: number; name: string }[];
};

export default async function Templates({ params }: { params: Promise<{ branch: string }> }) {
  const { branch } = await params;
  const { scope } = await pageScope(branch, "manager");
  const [ts, skills] = await Promise.all([
    listTemplates(scope) as Promise<T[]>,
    listSkills(scope) as Promise<{ id: string; name: string }[]>,
  ]);
  const today = todayIn(scope.zone);
  const sk = skills.map((s) => ({ id: s.id, name: s.name }));
  return (
    <>
      <div className="between title">
        <div>
          <h1>الگوی شیفت</h1>
          <p>الگوها برای هفته‌های آینده استفاده می‌شوند؛ برنامهٔ منتشرشده خودکار بازنویسی نمی‌شود.</p>
        </div>
        {skills.length > 0 && <TemplateEditor branch={branch} skills={sk} today={today} />}
      </div>
      {skills.length === 0 && <p className="banner warn">ابتدا مهارت‌ها را تعریف کنید.</p>}
      <div className="grid2">
        {WEEKDAYS.map((d, wd) => {
          const list = ts.filter((t) => t.weekday === wd);
          return (
            <section key={d} className="card">
              <div className="panelhead">
                <h2>{d}</h2>
              </div>
              <div className="pad">
                {list.length === 0 && <p className="sub">بدون الگو</p>}
                {list.map((t) => (
                  <div key={t.id} className="task between">
                    <span>
                      <b>{t.label}</b> · {faDigits(t.starts)} تا {faDigits(t.ends)}
                      {t.nextDay && " (روز بعد)"}
                      <br />
                      <small className="sub">
                        {t.needs.map((n) => `${n.name} ×${faDigits(n.qty)}`).join("، ")} · استراحت{" "}
                        {faDigits(t.breakMin)} دقیقه · از {faDay(t.validFrom)}
                        {t.validUntil ? ` تا ${faDay(t.validUntil)}` : ""}
                      </small>
                    </span>
                    <span className="row">
                      <TemplateEditor branch={branch} skills={sk} today={today} edit={t} />
                      <ArchiveTemplate branch={branch} id={t.id} />
                    </span>
                  </div>
                ))}
              </div>
            </section>
          );
        })}
      </div>
    </>
  );
}
