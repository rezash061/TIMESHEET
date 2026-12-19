import { z } from "zod";
import { api, created, accepted, uuid, isoDate } from "@/shared/server/handler";

import { listCorrections } from "@/modules/attendance/service";
export const GET = api({ auth: "member" }, async (c) =>
  listCorrections(c.scope!, c.query.get("state") ?? undefined),
);
