import { publicMenu } from "@/modules/ordering/service";
import { load } from "@/ui/server/page";
import { currentGuest } from "@/ui/server/guest";
import { one, pool } from "@/shared/server/db";
import type { PublicMenu } from "@/ui/guest/menu-data";
import { MenuView } from "./menu-view";

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const m = await publicMenu(slug).catch(() => null);
  return { title: m ? `منوی ${m.branch.name}` : "منو" };
}

export default async function GuestMenu({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const menu = JSON.parse(JSON.stringify(await load(publicMenu(slug)))) as PublicMenu;
  const g = await currentGuest();
  let table: string | null = null;
  if (g && !g.expired) {
    const t = await one<{ label: string; slug: string }>(
      pool(),
      `SELECT t.label,b.slug FROM cafe_tables t JOIN branches b ON b.org=t.org AND b.id=t.branch WHERE t.org=$1 AND t.branch=$2 AND t.id=$3`,
      [g.org, g.branch, g.desk],
    );
    if (t?.slug === slug) table = t.label;
  }
  return <MenuView slug={slug} menu={menu} table={table} />;
}
