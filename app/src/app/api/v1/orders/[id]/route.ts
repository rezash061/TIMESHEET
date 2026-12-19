import { z } from "zod";
import { api, created, accepted, uuid, isoDate } from "@/shared/server/handler";

import { guestOrder } from "@/modules/ordering/service";
export const GET = api(
  { auth: "guest", guestOptional: true, rate: { limit: 120, windowSec: 60 } },
  async (c) => guestOrder(c.guest, uuid.parse(c.params.id)),
);
