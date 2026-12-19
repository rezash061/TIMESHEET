import { z } from "zod";
import { api, created, accepted, uuid, isoDate } from "@/shared/server/handler";

import { decideCorrection } from "@/modules/attendance/service";
export const POST = api(
  {
    auth: "manager",
    body: z.object({ approve: z.boolean(), note: z.string().max(300).optional() }),
    idempotent: true,
  },
  async (c) => decideCorrection(c.scope!, uuid.parse(c.params.id), c.body, c.ifMatch),
);
