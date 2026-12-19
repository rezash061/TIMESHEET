import { NextResponse } from "next/server";
import { api } from "@/shared/server/handler";
import { settle } from "@/modules/ordering/service";
import { AppError } from "@/shared/server/errors";
// Normalized callback contract. The status in the request is never trusted: settle() inquires the provider server-side.
async function handle(provider: string, ref: string | null, browser: boolean) {
  if (!ref || ref.length > 100) throw new AppError("BAD_REQUEST", "reference missing");
  const r = await settle(provider, ref, "callback");
  if (browser)
    return NextResponse.redirect(new URL(`/track/${r.order}/payment`, process.env.APP_ORIGIN), 303);
  return { ok: true, state: r.state };
}
export const GET = api({ auth: "public", rate: { limit: 120, windowSec: 60 } }, async (c) =>
  handle(c.params.provider, c.query.get("ref"), true),
);
export const POST = api({ auth: "public", rate: { limit: 240, windowSec: 60 } }, async (c) => {
  const ct = c.req.headers.get("content-type") ?? "";
  if (ct.includes("application/json")) {
    const b = (await c.req.json().catch(() => ({}))) as { ref?: string };
    return handle(c.params.provider, b.ref ?? null, false);
  }
  const f = await c.req.formData();
  return handle(c.params.provider, String(f.get("ref") ?? ""), true);
});
