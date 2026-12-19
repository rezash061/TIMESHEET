import { z } from "zod";
import { api, created, accepted, uuid, isoDate } from "@/shared/server/handler";

import { listAttendance } from "@/modules/attendance/service";
import { addDays, todayIn } from "@/shared/time/zone";
export const GET = api({ auth: "member" }, async (c) => {
  const until = isoDate.parse(c.query.get("until") ?? addDays(todayIn(c.scope!.zone), 1));
  const from = isoDate.parse(c.query.get("from") ?? addDays(until, -14));
  const person = c.query.get("person");
  return listAttendance(c.scope!, from, until, person ? uuid.parse(person) : undefined);
});
