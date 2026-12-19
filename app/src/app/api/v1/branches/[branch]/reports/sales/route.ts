import { z } from "zod";
import { api, created, accepted, uuid, isoDate } from "@/shared/server/handler";

import { salesReport } from "@/modules/payments/service";
export const GET = api({ auth: "manager" }, async (c) =>
  salesReport(c.scope!, isoDate.parse(c.query.get("from")), isoDate.parse(c.query.get("until"))),
);
