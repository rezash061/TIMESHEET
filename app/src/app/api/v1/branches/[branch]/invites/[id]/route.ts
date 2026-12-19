import { z } from "zod";
import { api, created, accepted, uuid, isoDate } from "@/shared/server/handler";

import { revokeInvite } from "@/modules/tenancy/service";
export const DELETE = api({ auth: "manager", idempotent: true }, async (c) =>
  revokeInvite(c.scope!, uuid.parse(c.params.id)),
);
