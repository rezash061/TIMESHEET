import { z } from "zod";
import { api, created, accepted, uuid, isoDate } from "@/shared/server/handler";

import { sendOffers, slotOffers } from "@/modules/scheduling/application/replace";
export const GET = api({ auth: "manager" }, async (c) => slotOffers(c.scope!, uuid.parse(c.params.id)));
export const POST = api(
  {
    auth: "manager",
    body: z.object({
      persons: z.array(uuid).min(1, "حداقل یک نفر").max(20),
      expiresMin: z.number().int().min(5).max(10080),
    }),
    idempotent: true,
  },
  async (c) => created(await sendOffers(c.scope!, uuid.parse(c.params.id), c.body)),
);
