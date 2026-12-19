import { z } from "zod";
import { api, created, accepted, uuid, isoDate } from "@/shared/server/handler";

import { setItemState } from "@/modules/catalog/service";
export const PATCH = api(
  {
    auth: "member",
    perm: "catalog.availability",
    body: z.object({ state: z.enum(["available", "soldout", "hidden"]) }),
    idempotent: true,
  },
  async (c) => setItemState(c.scope!, uuid.parse(c.params.id), c.body.state, c.ifMatch),
);
