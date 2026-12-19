import { z } from "zod";
import { api, created, accepted, uuid, isoDate } from "@/shared/server/handler";

import { PeriodBody, deletePeriod, updatePeriod } from "@/modules/availability/service";
export const PUT = api(
  { auth: "member", body: PeriodBody, idempotent: true, requireIfMatch: true },
  async (c) => updatePeriod(c.scope!, uuid.parse(c.params.id), c.body, c.ifMatch),
);
export const DELETE = api({ auth: "member", idempotent: true }, async (c) =>
  deletePeriod(c.scope!, uuid.parse(c.params.id)),
);
