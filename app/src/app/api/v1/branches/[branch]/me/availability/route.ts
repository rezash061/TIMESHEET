import { z } from "zod";
import { api, created, accepted, uuid, isoDate } from "@/shared/server/handler";

import { PeriodBody, createPeriod, listMyPeriods } from "@/modules/availability/service";
export const GET = api({ auth: "member" }, async (c) => listMyPeriods(c.scope!));
export const POST = api({ auth: "member", body: PeriodBody, idempotent: true }, async (c) =>
  created(await createPeriod(c.scope!, c.body)),
);
