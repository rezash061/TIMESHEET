import { z } from "zod";
import { api, created, accepted, uuid, isoDate } from "@/shared/server/handler";

import { acceptInvite } from "@/modules/tenancy/service";
export const POST = api(
  {
    auth: "session",
    body: z.object({ token: z.string().min(10).max(100) }),
    idempotent: true,
    rate: { limit: 20, windowSec: 600 },
  },
  async (c) => acceptInvite(c.session!, c.body.token),
);
