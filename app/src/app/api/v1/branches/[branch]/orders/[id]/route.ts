import { z } from "zod";
import { api, created, accepted, uuid, isoDate } from "@/shared/server/handler";

import { orderView } from "@/modules/ordering/service";
import { notFound } from "@/shared/server/errors";
export const GET = api({ auth: "member", perm: "orders.manage" }, async (c) => {
  const o = await orderView(c.scope!.org, c.scope!.branch, uuid.parse(c.params.id));
  if (!o) throw notFound("سفارش");
  const { guestHash: _g, ...rest } = o;
  return rest;
});
