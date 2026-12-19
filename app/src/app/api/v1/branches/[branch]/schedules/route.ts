import { z } from "zod";
import { api, created, accepted, uuid, isoDate } from "@/shared/server/handler";

import { weekReadiness } from "@/modules/reporting/dashboard";
export const GET = api({ auth: "manager" }, async (c) =>
  weekReadiness(c.scope!, isoDate.parse(c.query.get("week"))),
);
