import { z } from "zod";
import { api, created, accepted, uuid, isoDate } from "@/shared/server/handler";

import { sandboxIdentities, sandboxLogin } from "@/modules/identity/service";
export const GET = api({ auth: "public" }, async () => sandboxIdentities());
export const POST = api(
  { auth: "public", body: z.object({ account: uuid }), rate: { limit: 30, windowSec: 60 } },
  async (c) => sandboxLogin(c.body.account),
);
