import { z } from "zod";
import { api, created, accepted, uuid, isoDate } from "@/shared/server/handler";

import { retryRefund } from "@/modules/payments/service";
export const POST = api({ auth: "manager", idempotent: true }, async (c) =>
  retryRefund(c.scope!, uuid.parse(c.params.id)),
);
