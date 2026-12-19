import { z } from "zod";
import { api, created, accepted, uuid, isoDate } from "@/shared/server/handler";

import { myShifts } from "@/modules/reporting/dashboard";
import { addDays, todayIn } from "@/shared/time/zone";
export const GET = api({ auth: "member" }, async (c) => {
  const from = isoDate.parse(c.query.get("from") ?? todayIn(c.scope!.zone));
  return myShifts(c.scope!, from, isoDate.parse(c.query.get("until") ?? addDays(from, 7)));
});
