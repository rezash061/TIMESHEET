import { NextResponse } from "next/server";
import { api } from "@/shared/server/handler";
import { publicMenu } from "@/modules/ordering/service";
export const GET = api({ auth: "public", rate: { limit: 240, windowSec: 60 } }, async (c) => {
  const m = await publicMenu(c.params.slug);
  // public, non-personalized data: safe for short shared caching and the service-worker allowlist
  return NextResponse.json(m, {
    headers: { "cache-control": "public, max-age=15, stale-while-revalidate=60" },
  });
});
