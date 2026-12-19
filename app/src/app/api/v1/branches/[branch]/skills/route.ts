import { z } from "zod";
import { api, created, accepted, uuid, isoDate } from "@/shared/server/handler";

import { createSkill, listSkills } from "@/modules/workforce/service";
export const GET = api({ auth: "member" }, async (c) => listSkills(c.scope!));
export const POST = api(
  { auth: "manager", body: z.object({ name: z.string().trim().min(2).max(40) }), idempotent: true },
  async (c) => created(await createSkill(c.scope!, c.body.name)),
);
