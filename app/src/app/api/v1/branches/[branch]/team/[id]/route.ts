import { z } from "zod";
import { api, created, accepted, uuid, isoDate } from "@/shared/server/handler";

import { MemberPatch, patchMember } from "@/modules/workforce/service";
export const PATCH = api(
  { auth: "manager", body: MemberPatch, idempotent: true, requireIfMatch: true },
  async (c) => patchMember(c.scope!, uuid.parse(c.params.id), c.body, c.ifMatch),
);
