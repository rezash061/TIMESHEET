import { z } from "zod";
import { api, created, accepted, uuid, isoDate } from "@/shared/server/handler";

import { ExceptionBody, createException, listExceptions } from "@/modules/workforce/service";
import { addDays, todayIn } from "@/shared/time/zone";
export const GET = api({ auth: "manager" }, async (c) => {
  const from = isoDate.parse(c.query.get("from") ?? todayIn(c.scope!.zone));
  return listExceptions(c.scope!, from, isoDate.parse(c.query.get("until") ?? addDays(from, 42)));
});
export const POST = api({ auth: "manager", body: ExceptionBody, idempotent: true }, async (c) =>
  created(await createException(c.scope!, c.body)),
);
