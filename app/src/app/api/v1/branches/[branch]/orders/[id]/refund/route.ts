import { z } from "zod";
import { api, created, accepted, uuid, isoDate } from "@/shared/server/handler";

import { requestRefund } from "@/modules/payments/service";
export const POST = api(
  { auth: "manager", body: z.object({ reason: z.string().trim().min(3).max(300) }), idempotent: true },
  async (c) => created(await requestRefund(c.scope!, uuid.parse(c.params.id), c.body)),
);
