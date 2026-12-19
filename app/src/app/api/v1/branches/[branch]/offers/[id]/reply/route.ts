import { z } from "zod";
import { api, created, accepted, uuid, isoDate } from "@/shared/server/handler";

import { replyOffer } from "@/modules/scheduling/application/replace";
export const POST = api(
  { auth: "member", body: z.object({ accept: z.boolean() }), idempotent: true },
  async (c) => replyOffer(c.scope!, uuid.parse(c.params.id), c.body),
);
