import { z } from "zod";
import { api, created, accepted, uuid, isoDate } from "@/shared/server/handler";

import { patchSlot } from "@/modules/scheduling/application/review";
export const PATCH = api(
  {
    auth: "manager",
    body: z.object({ person: uuid.nullable(), locked: z.boolean().default(false) }),
    idempotent: true,
    requireIfMatch: true,
  },
  async (c) => patchSlot(c.scope!, uuid.parse(c.params.id), uuid.parse(c.params.slot), c.body, c.ifMatch),
);
