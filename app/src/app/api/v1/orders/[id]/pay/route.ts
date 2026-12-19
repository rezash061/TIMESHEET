import { z } from "zod";
import { api, created, accepted, uuid, isoDate } from "@/shared/server/handler";

import { pay } from "@/modules/ordering/service";
export const POST = api({ auth: "guest", idempotent: true, rate: { limit: 20, windowSec: 300 } }, async (c) =>
  pay(c.guest, uuid.parse(c.params.id)),
);
