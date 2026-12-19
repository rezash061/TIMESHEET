import { z } from "zod";
import { api, created, accepted, uuid, isoDate } from "@/shared/server/handler";

import { OrgCreate, createOrganization } from "@/modules/tenancy/service";
export const POST = api(
  { auth: "session", body: OrgCreate, idempotent: true, rate: { limit: 10, windowSec: 600 } },
  async (c) => created(await createOrganization(c.session!, c.body)),
);
