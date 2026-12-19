import { z } from "zod";
import { api, created, accepted, uuid, isoDate } from "@/shared/server/handler";

import { patchTable } from "@/modules/catalog/service";
export const PATCH = api(
  {
    auth: "manager",
    body: z.object({ label: z.string().trim().min(1).max(20), active: z.boolean() }),
    idempotent: true,
    requireIfMatch: true,
  },
  async (c) => patchTable(c.scope!, uuid.parse(c.params.id), c.body, c.ifMatch),
);
