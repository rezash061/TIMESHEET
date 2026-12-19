import { z } from "zod";
import { api, created, accepted, uuid, isoDate } from "@/shared/server/handler";

import { branchOrders } from "@/modules/ordering/service";
export const GET = api({ auth: "member", perm: "orders.manage" }, async (c) => ({
  orders: await branchOrders(c.scope!, c.query.get("tab") ?? "all"),
  fetchedAt: new Date().toISOString(),
}));
