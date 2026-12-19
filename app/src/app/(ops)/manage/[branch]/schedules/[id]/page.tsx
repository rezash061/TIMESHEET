import { notFound } from "next/navigation";
import { pageScope, load } from "@/ui/server/page";
import { scheduleBoard } from "@/modules/reporting/dashboard";
import { isUuid } from "@/shared/server/authorize";
import { todayIn } from "@/shared/time/zone";
import { Board, type BoardData } from "./board";

export const metadata = { title: "بررسی چیدمان" };

export default async function SchedulePage({
  params,
  searchParams,
}: {
  params: Promise<{ branch: string; id: string }>;
  searchParams: Promise<{ slot?: string }>;
}) {
  const { branch, id } = await params;
  const { slot } = await searchParams;
  if (!isUuid(id)) notFound();
  const { scope } = await pageScope(branch, "manager");
  const b = await load(scheduleBoard(scope, id));
  if (!b) notFound();
  const data = JSON.parse(JSON.stringify(b)) as BoardData;
  return (
    <Board
      key={`${id}:${String(data.schedule.rev)}`}
      branch={branch}
      zone={scope.zone}
      today={todayIn(scope.zone)}
      data={data}
      openSlot={slot && isUuid(slot) ? slot : undefined}
    />
  );
}
