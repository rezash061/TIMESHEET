import { z } from "zod";
import { api, created, accepted, uuid, isoDate } from "@/shared/server/handler";

import { transition } from "@/modules/ordering/service";
export const POST = api(
  {
    auth: "member",
    perm: "orders.manage",
    body: z.object({
      to: z.enum(["accepted", "preparing", "ready", "served", "cancelled"]),
      reason: z.string().max(300).optional(),
    }),
    idempotent: true,
  },
  async (c) => transition(c.scope!, uuid.parse(c.params.id), c.body, c.ifMatch),
);
