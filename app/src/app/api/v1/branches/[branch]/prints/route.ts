import { z } from "zod";
import { api, created, accepted, uuid, isoDate } from "@/shared/server/handler";

import { listPrints } from "@/modules/printing/service";
export const GET = api({ auth: "member", perm: "prints.manage" }, async (c) =>
  listPrints(c.scope!, c.query.get("order") ? uuid.parse(c.query.get("order")) : undefined),
);
