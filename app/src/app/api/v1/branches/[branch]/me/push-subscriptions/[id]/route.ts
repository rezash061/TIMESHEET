import { z } from "zod";
import { api, created, accepted, uuid, isoDate } from "@/shared/server/handler";

import { deletePush } from "@/modules/notifications/service";
export const DELETE = api({ auth: "member", idempotent: true }, async (c) =>
  deletePush(c.scope!, uuid.parse(c.params.id)),
);
