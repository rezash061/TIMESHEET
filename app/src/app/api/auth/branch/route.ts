import { NextResponse, type NextRequest } from "next/server";
import { isUuid } from "@/shared/server/authorize";
import { cookieBase } from "@/shared/server/session";
import { safeNext } from "@/modules/identity/service";

/** Remembers which branch the staff panel shows. A preference only: every request re-checks membership. */
export function GET(req: NextRequest) {
  const b = req.nextUrl.searchParams.get("branch") ?? "";
  const res = NextResponse.redirect(
    new URL(safeNext(req.nextUrl.searchParams.get("next") ?? "/me"), req.nextUrl.origin),
    303,
  );
  if (isUuid(b)) res.cookies.set("sarv_branch", b, { ...cookieBase(), maxAge: 180 * 86400 });
  return res;
}
