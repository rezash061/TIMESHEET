import { api } from "@/shared/server/handler";
import { one, pool } from "@/shared/server/db";
import { config } from "@/shared/server/config";
export const GET = api({ auth: "public" }, async () => {
  const r = await one<{ ok: number }>(pool(), "SELECT 1 AS ok");
  const c = config();
  return { ok: r?.ok === 1, mode: c.APP_MODE, missing: c.missing };
});
