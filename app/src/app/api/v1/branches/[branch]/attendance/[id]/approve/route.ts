import { z } from "zod";
import { api, created, accepted, uuid, isoDate } from "@/shared/server/handler";

import { approveEntry } from "@/modules/attendance/service";
export const POST = api({ auth: "manager", idempotent: true }, async (c) =>
  approveEntry(c.scope!, uuid.parse(c.params.id), c.ifMatch),
);
