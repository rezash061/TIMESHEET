import { notFound } from "next/navigation";
import { staffScope } from "@/ui/server/staff";
import { can } from "@/shared/server/authorize";
import { branchOrders } from "@/modules/ordering/service";
import { OrderQueue, type QueueOrder } from "@/ui/ops/order-queue";

export const metadata = { title: "صف سفارش‌ها" };

export default async function Queue({ searchParams }: { searchParams: Promise<{ tab?: string }> }) {
  const { tab = "all" } = await searchParams;
  const { scope } = await staffScope();
  if (!can(scope, "orders.manage")) notFound();
  const orders = JSON.parse(JSON.stringify(await branchOrders(scope, tab))) as QueueOrder[];
  return (
    <OrderQueue branch={scope.branch} tab={tab} orders={orders} detailBase="/me/queue" canCancel={false} />
  );
}
