import { NextResponse } from "next/server";
import { api } from "@/shared/server/handler";
import { oidcStart } from "@/modules/identity/service";
export const GET = api({ auth: "public", rate: { limit: 30, windowSec: 60 } }, async (c) =>
  NextResponse.redirect(
    await oidcStart(
      c.query.get("next") ?? "/launch",
      c.query.get("prompt") === "login" ? { prompt: "login" } : {},
    ),
  ),
);
