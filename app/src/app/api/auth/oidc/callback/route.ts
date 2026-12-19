import { NextResponse } from "next/server";
import { api } from "@/shared/server/handler";
import { oidcCallback } from "@/modules/identity/service";
export const GET = api({ auth: "public", rate: { limit: 30, windowSec: 60 } }, async (c) => {
  const r = await oidcCallback(c.query.get("code") ?? "", c.query.get("state") ?? "");
  return NextResponse.redirect(new URL(r.next, process.env.APP_ORIGIN));
});
