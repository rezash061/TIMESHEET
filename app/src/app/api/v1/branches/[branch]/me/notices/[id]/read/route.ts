import { z } from "zod";
import { api, created, accepted, uuid, isoDate } from "@/shared/server/handler";

import { markRead } from "@/modules/notifications/service";
export const POST = api({ auth: "member", idempotent: true }, async (c) =>
  markRead(c.scope!, uuid.parse(c.params.id)),
);
