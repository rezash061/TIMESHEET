import { z } from "zod";
import { api, created, accepted, uuid, isoDate } from "@/shared/server/handler";

import { inquirePayment } from "@/modules/payments/service";
export const POST = api(
  { auth: "manager", idempotent: true, rate: { limit: 30, windowSec: 60 } },
  async (c) => inquirePayment(c.scope!, uuid.parse(c.params.id)),
);
