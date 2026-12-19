import "server-only";
import { notFound, redirect } from "next/navigation";
import { headers } from "next/headers";
import { branchScope, myBranches, type Scope } from "@/shared/server/authorize";
import { pool } from "@/shared/server/db";
import { AppError } from "@/shared/server/errors";
import { currentSession, type Session } from "@/shared/server/session";

async function here() {
  const h = await headers();
  return h.get("x-pathname") ?? "/launch";
}

export async function requireSession(): Promise<Session> {
  const s = await currentSession();
  if (!s) redirect(`/login?next=${encodeURIComponent(await here())}`);
  return s;
}

/** Page-level scope: unauthenticated → login, foreign/missing branch → 404, wrong panel → 404. */
export async function pageScope(
  branch: string,
  panel: "manager" | "member" = "member",
): Promise<{ session: Session; scope: Scope }> {
  const session = await requireSession();
  let scope: Scope;
  try {
    scope = await branchScope(pool(), session.account, branch);
  } catch (e) {
    if (e instanceof AppError) notFound();
    throw e;
  }
  if (panel === "manager" && scope.role !== "manager") notFound();
  return { session, scope };
}

export async function branchesOf(session: Session) {
  return myBranches(pool(), session.account);
}

/** Run a service call from a page; domain 404s become the Next not-found page. */
export async function load<T>(p: Promise<T>): Promise<T> {
  try {
    return await p;
  } catch (e) {
    if (e instanceof AppError && (e.code === "NOT_FOUND" || e.code === "FORBIDDEN")) notFound();
    throw e;
  }
}
