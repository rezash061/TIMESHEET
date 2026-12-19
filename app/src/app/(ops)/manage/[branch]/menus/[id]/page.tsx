import { notFound } from "next/navigation";
import { pageScope, load } from "@/ui/server/page";
import { isUuid } from "@/shared/server/authorize";
import { pool } from "@/shared/server/db";
import { readTree } from "@/modules/catalog/service";
import { MenuEditor, type Tree } from "./editor";

export const metadata = { title: "ویرایش منو" };

export default async function MenuPage({ params }: { params: Promise<{ branch: string; id: string }> }) {
  const { branch, id } = await params;
  if (!isUuid(id)) notFound();
  const { scope } = await pageScope(branch, "manager");
  const t = await load(readTree(pool(), scope, id));
  const tree = JSON.parse(JSON.stringify(t)) as Tree & {
    id: string;
    state: string;
    rev: number;
    version: number;
  };
  return <MenuEditor key={tree.rev} branch={branch} initial={tree} />;
}
