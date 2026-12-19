import "server-only";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { pageScope, requireSession, branchesOf } from "./page";

/** Staff panel scope: branch from the remembered preference, falling back to the first membership. */
export async function staffScope() {
  const session = await requireSession();
  const all = await branchesOf(session);
  if (!all.length) redirect("/launch");
  const pref = (await cookies()).get("sarv_branch")?.value;
  const b = all.find((x) => x.branch === pref) ?? all[0];
  const r = await pageScope(b.branch, "member");
  return { ...r, branches: all };
}
