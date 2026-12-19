import { z } from "zod";
import { api, created, accepted, uuid, isoDate } from "@/shared/server/handler";

import { publishMenu } from "@/modules/catalog/service";
export const POST = api({ auth: "manager", idempotent: true, requireIfMatch: true }, async (c) =>
  publishMenu(c.scope!, uuid.parse(c.params.id), c.ifMatch),
);
