import { notFound } from "next/navigation";
import { staffScope } from "@/ui/server/staff";
import { can, isUuid } from "@/shared/server/authorize";
import { OrderDetail } from "@/ui/ops/order-detail";

export const metadata = { title: "جزئیات سفارش" };

export default async function StaffOrder({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { scope } = await staffScope();
  if (!isUuid(id) || !can(scope, "orders.manage")) notFound();
  return <OrderDetail scope={scope} id={id} base="/me/queue" />;
}
