import { z } from "zod";
import { api, created, accepted, uuid, isoDate } from "@/shared/server/handler";

import { listLeaves, requestLeave } from "@/modules/scheduling/application/leave";
export const GET = api({ auth: "member" }, async (c) =>
  listLeaves(c.scope!, c.scope!.role !== "manager" || c.query.get("mine") === "1"),
);
export const POST = api(
  {
    auth: "member",
    body: z.object({
      start: z.string().datetime({ offset: true }),
      end: z.string().datetime({ offset: true }),
      reason: z.string().max(500).optional(),
    }),
    idempotent: true,
  },
  async (c) => created(await requestLeave(c.scope!, c.body)),
);
