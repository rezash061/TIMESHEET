import { z } from "zod";
import { api, created, accepted, uuid, isoDate } from "@/shared/server/handler";

import { timeReport } from "@/modules/attendance/service";
export const GET = api({ auth: "member" }, async (c) =>
  timeReport(c.scope!, isoDate.parse(c.query.get("from")), isoDate.parse(c.query.get("until"))),
);
