import { notFound } from "next/navigation";
import { pageScope } from "@/ui/server/page";
import { isUuid } from "@/shared/server/authorize";
import { OrderDetail } from "@/ui/ops/order-detail";

export const metadata = { title: "جزئیات سفارش" };

export default async function OrderPage({ params }: { params: Promise<{ branch: string; id: string }> }) {
  const { branch, id } = await params;
  if (!isUuid(id)) notFound();
  const { scope } = await pageScope(branch, "manager");
  return <OrderDetail scope={scope} id={id} base={`/manage/${branch}/orders`} />;
}
