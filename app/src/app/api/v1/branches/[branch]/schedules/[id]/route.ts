import { z } from "zod";
import { api, created, accepted, uuid, isoDate } from "@/shared/server/handler";

import { scheduleBoard } from "@/modules/reporting/dashboard";
import { notFound } from "@/shared/server/errors";
export const GET = api({ auth: "manager" }, async (c) => {
  const b = await scheduleBoard(c.scope!, uuid.parse(c.params.id));
  if (!b) throw notFound("برنامه");
  return b;
});
