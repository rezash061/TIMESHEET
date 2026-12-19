import { z } from "zod";
import { api, created, accepted, uuid, isoDate } from "@/shared/server/handler";

import { cancelLeave } from "@/modules/scheduling/application/leave";
export const DELETE = api({ auth: "member", idempotent: true }, async (c) =>
  cancelLeave(c.scope!, uuid.parse(c.params.id)),
);
