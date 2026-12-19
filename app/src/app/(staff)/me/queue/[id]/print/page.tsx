import { notFound } from "next/navigation";
import { staffScope } from "@/ui/server/staff";
import { can, isUuid } from "@/shared/server/authorize";
import { PrintView } from "@/ui/ops/print-view";

export const metadata = { title: "چاپ" };

export default async function StaffPrint({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ job?: string }>;
}) {
  const { id } = await params;
  const { job } = await searchParams;
  const { scope } = await staffScope();
  if (!isUuid(id) || !job || !isUuid(job) || !can(scope, "prints.manage")) notFound();
  return <PrintView scope={scope} job={job} back={`/me/queue/${id}`} />;
}
