import { z } from "zod";
import { api, created, accepted, uuid, isoDate } from "@/shared/server/handler";

import { NextResponse } from "next/server";
import { visit } from "@/modules/ordering/service";
import { GUEST, cookieBase } from "@/shared/server/session";
export const POST = api(
  {
    auth: "public",
    body: z.object({ code: z.string().min(8).max(40) }),
    rate: { limit: 20, windowSec: 300 },
  },
  async (c) => {
    const v = await visit(c.params.slug, c.body.code);
    const res = NextResponse.json(
      { table: v.table, branch: v.branch, slug: v.slug },
      { headers: { "cache-control": "no-store" } },
    );
    res.cookies.set(GUEST, v.nonce, { ...cookieBase(), maxAge: 6 * 3600 });
    return res;
  },
);
