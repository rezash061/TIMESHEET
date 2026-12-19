import { z } from "zod";
import { api, created, accepted, uuid, isoDate } from "@/shared/server/handler";

import { confirmRefund } from "@/modules/payments/service";
export const POST = api(
  {
    auth: "manager",
    body: z.object({ reference: z.string().trim().min(3).max(100), requestId: uuid }),
    idempotent: true,
  },
  async (c) =>
    confirmRefund(c.scope!, uuid.parse(c.params.id), c.body, c.req.headers.get("x-step-up"), c.ifMatch),
);
