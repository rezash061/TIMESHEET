import { notFound } from "next/navigation";
import { publicMenu } from "@/modules/ordering/service";
import { load } from "@/ui/server/page";
import type { PublicMenu } from "@/ui/guest/menu-data";
import { ItemSheet } from "./sheet";

export const metadata = { title: "انتخاب آیتم" };

export default async function ItemPage({ params }: { params: Promise<{ slug: string; id: string }> }) {
  const { slug, id } = await params;
  const menu = JSON.parse(JSON.stringify(await load(publicMenu(slug)))) as PublicMenu;
  for (const m of menu.menus)
    for (const c of m.categories) {
      const it = c.items.find((x) => x.id === id);
      if (it)
        return (
          <ItemSheet
            slug={slug}
            menu={{ id: m.id, rev: m.rev, active: m.active }}
            item={it}
            accepting={menu.accepting}
          />
        );
    }
  notFound();
}
