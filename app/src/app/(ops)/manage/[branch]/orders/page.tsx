import { pageScope } from "@/ui/server/page";
import { branchOrders } from "@/modules/ordering/service";
import { OrderQueue, type QueueOrder } from "@/ui/ops/order-queue";

export const metadata = { title: "صف سفارش‌ها" };

export default async function Orders({
  params,
  searchParams,
}: {
  params: Promise<{ branch: string }>;
  searchParams: Promise<{ tab?: string }>;
}) {
  const { branch } = await params;
  const { tab = "all" } = await searchParams;
  const { scope } = await pageScope(branch, "manager");
  const orders = JSON.parse(JSON.stringify(await branchOrders(scope, tab))) as QueueOrder[];
  return (
    <OrderQueue branch={branch} tab={tab} orders={orders} detailBase={`/manage/${branch}/orders`} canCancel />
  );
}
