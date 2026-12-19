import { notFound } from "next/navigation";
import { pageScope } from "@/ui/server/page";
import { isUuid } from "@/shared/server/authorize";
import { PrintView } from "@/ui/ops/print-view";

export const metadata = { title: "چاپ و بازچاپ" };

export default async function PrintPage({
  params,
  searchParams,
}: {
  params: Promise<{ branch: string; id: string }>;
  searchParams: Promise<{ job?: string }>;
}) {
  const { branch, id } = await params;
  const { job } = await searchParams;
  if (!isUuid(id) || !job || !isUuid(job)) notFound();
  const { scope } = await pageScope(branch, "manager");
  return <PrintView scope={scope} job={job} back={`/manage/${branch}/orders/${id}`} />;
}
