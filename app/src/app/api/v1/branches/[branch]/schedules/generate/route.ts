import { z } from "zod";
import { api, created, accepted, uuid, isoDate } from "@/shared/server/handler";

import { requestGenerate } from "@/modules/scheduling/application/generate";
export const POST = api(
  {
    auth: "manager",
    body: z.object({ week: isoDate, base: uuid.optional(), lockedSlots: z.array(uuid).max(500).default([]) }),
    idempotent: true,
    rate: { limit: 30, windowSec: 600 },
  },
  async (c) => accepted(await requestGenerate(c.scope!, c.body, c.idemKey!)),
);
