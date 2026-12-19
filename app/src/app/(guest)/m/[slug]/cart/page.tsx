import { publicMenu } from "@/modules/ordering/service";
import { load } from "@/ui/server/page";
import { currentGuest } from "@/ui/server/guest";
import type { PublicMenu } from "@/ui/guest/menu-data";
import { CartView } from "./cart-view";

export const metadata = { title: "مرور سفارش" };

export default async function CartPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const menu = JSON.parse(JSON.stringify(await load(publicMenu(slug)))) as PublicMenu;
  const g = await currentGuest();
  return <CartView slug={slug} menu={menu} hasTable={!!g && !g.expired} />;
}
