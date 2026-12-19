import { z } from "zod";
import { api, created, accepted, uuid, isoDate } from "@/shared/server/handler";

import { publish } from "@/modules/scheduling/application/review";
export const POST = api(
  {
    auth: "manager",
    body: z.object({ allowGaps: z.boolean().default(false) }),
    idempotent: true,
    requireIfMatch: true,
  },
  async (c) => publish(c.scope!, uuid.parse(c.params.id), c.body, c.ifMatch),
);
