import { z } from "zod";
import { api, created, accepted, uuid, isoDate } from "@/shared/server/handler";

import { sandboxDecide } from "@/modules/payments/service";
export const POST = api(
  {
    auth: "public",
    body: z.object({
      outcome: z.enum(["success", "failure", "pending", "delayed", "duplicate", "mismatch"]),
    }),
    rate: { limit: 60, windowSec: 60 },
  },
  async (c) => sandboxDecide(c.params.ref, c.body.outcome),
);
