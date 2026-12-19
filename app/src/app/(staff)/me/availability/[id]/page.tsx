import { notFound } from "next/navigation";
import Link from "next/link";
import { staffScope } from "@/ui/server/staff";
import { listMyPeriods } from "@/modules/availability/service";
import { isUuid } from "@/shared/server/authorize";
import { addDays, todayIn, weekStartOf } from "@/shared/time/zone";
import type { Period } from "@/ui/server/rules";
import { PeriodForm } from "./period-form";

export const metadata = { title: "فرم امکان حضور" };

export default async function PeriodPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { scope } = await staffScope();
  let p: Period | undefined;
  if (id !== "new") {
    if (!isUuid(id)) notFound();
    p = ((await listMyPeriods(scope)) as Period[]).find((x) => x.id === id);
    if (!p) notFound();
  }
  const next = addDays(weekStartOf(todayIn(scope.zone), scope.policy.weekStart), 7);
  return (
    <div className="stack">
      <Link className="btn link" href="/me/availability">
        ← دوره‌های حضور
      </Link>
      <h1>{p ? "ویرایش دورهٔ حضور" : "دورهٔ تازه"}</h1>
      <PeriodForm
        branch={scope.branch}
        period={p ? JSON.parse(JSON.stringify(p)) : undefined}
        defaultFrom={next}
        defaultUntil={addDays(next, 91)}
      />
    </div>
  );
}
