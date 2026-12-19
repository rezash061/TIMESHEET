import { z } from "zod";
import { api, created, accepted, uuid, isoDate } from "@/shared/server/handler";

import { InviteCreate, createInvite, listInvites } from "@/modules/tenancy/service";
export const GET = api({ auth: "manager" }, async (c) => listInvites(c.scope!));
export const POST = api({ auth: "manager", body: InviteCreate, idempotent: true }, async (c) =>
  created(await createInvite(c.scope!, c.body)),
);
