import { z } from "zod";
import { api, created, accepted, uuid, isoDate } from "@/shared/server/handler";

import { getPrint, updatePrint } from "@/modules/printing/service";
export const GET = api({ auth: "member", perm: "prints.manage" }, async (c) =>
  getPrint(c.scope!, uuid.parse(c.params.id)),
);
export const PATCH = api(
  {
    auth: "member",
    perm: "prints.manage",
    body: z.object({
      state: z.enum(["opened", "confirmed", "failed"]),
      failure: z.string().max(200).optional(),
    }),
    idempotent: true,
  },
  async (c) => updatePrint(c.scope!, uuid.parse(c.params.id), c.body, c.ifMatch),
);
