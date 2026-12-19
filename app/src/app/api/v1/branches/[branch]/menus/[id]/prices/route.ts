import { z } from "zod";
import { api, created, accepted, uuid, isoDate } from "@/shared/server/handler";

import { PriceChange, bulkPrices } from "@/modules/catalog/service";
export const POST = api({ auth: "manager", body: PriceChange, idempotent: true }, async (c) =>
  bulkPrices(c.scope!, uuid.parse(c.params.id), c.body),
);
