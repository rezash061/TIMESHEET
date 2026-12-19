import { z } from "zod";
import { api, created, accepted, uuid, isoDate } from "@/shared/server/handler";

import { createPrint } from "@/modules/printing/service";
export const POST = api(
  {
    auth: "member",
    perm: "prints.manage",
    body: z.object({ kind: z.enum(["receipt", "station"]), station: z.string().max(30).optional() }),
    idempotent: true,
  },
  async (c) => created(await createPrint(c.scope!, uuid.parse(c.params.id), c.body)),
);
