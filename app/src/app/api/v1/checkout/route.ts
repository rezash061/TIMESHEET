import { z } from "zod";
import { api, created, accepted, uuid, isoDate } from "@/shared/server/handler";

import { CheckoutBody, checkout } from "@/modules/ordering/service";
export const POST = api(
  {
    auth: "guest",
    guestOptional: true,
    body: CheckoutBody,
    idempotent: true,
    rate: { limit: 30, windowSec: 300 },
  },
  async (c) => created(await checkout(c.guest, c.body)),
);
