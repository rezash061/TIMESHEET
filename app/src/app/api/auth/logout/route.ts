import { api } from "@/shared/server/handler";
import { destroySession } from "@/shared/server/session";
export const POST = api({ auth: "public" }, async () => {
  await destroySession();
  return { ok: true };
});
