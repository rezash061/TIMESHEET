import { pageScope } from "@/ui/server/page";
import { getSettings } from "@/modules/tenancy/service";
import { faDateTime } from "@/ui/format";
import { SettingsForm, type Settings } from "./form";

const PLAN_FA: Record<string, string> = { pilot: "پایلوت" };
const SUBSCRIPTION_FA: Record<string, string> = { trial: "دورهٔ آزمایشی", active: "فعال" };

export const metadata = { title: "تنظیمات شعبه" };

export default async function SettingsPage({ params }: { params: Promise<{ branch: string }> }) {
  const { branch } = await params;
  const { scope } = await pageScope(branch, "manager");
  const s = JSON.parse(JSON.stringify(await getSettings(scope))) as Settings & {
    subscription: string;
    subscriptionUntil: string;
    plan: string;
    orgName: string;
  };
  const rd = s.readiness;
  return (
    <>
      <div className="title">
        <h1>تنظیمات شعبه</h1>
        <p>
          {s.orgName} · اشتراک {PLAN_FA[s.plan] ?? s.plan} (
          {SUBSCRIPTION_FA[s.subscription] ?? s.subscription}) تا{" "}
          {faDateTime(s.subscriptionUntil, scope.zone)}
        </p>
      </div>
      <div className="cols">
        <section className="card pad">
          <SettingsForm branch={branch} s={s} />
        </section>
        <section className="card pad stack">
          <h2>آمادگی فروش</h2>
          <ul className="plain">
            {[
              [rd.team, "دست‌کم یک عضو تیم"],
              [rd.templates, "الگوی شیفت"],
              [rd.menu, "منوی منتشرشده"],
              [rd.tables, "میز فعال با QR"],
              [rd.paymentTest, "یک پرداخت آزمایشی موفق"],
            ].map(([ok, t]) => (
              <li key={String(t)} className="between task">
                {t}
                <span className={`badge ${ok ? "green" : "orange"}`}>{ok ? "آماده" : "مانده"}</span>
              </li>
            ))}
          </ul>
          <p className="sub">فعال‌سازی سفارش‌گیری تا آماده شدن منو، میز و پرداخت آزمایشی ممکن نیست.</p>
        </section>
      </div>
    </>
  );
}
