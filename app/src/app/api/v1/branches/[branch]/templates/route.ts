import { z } from "zod";
import { api, created, accepted, uuid, isoDate } from "@/shared/server/handler";

import { TemplateBody, createTemplate, listTemplates } from "@/modules/workforce/service";
export const GET = api({ auth: "member" }, async (c) => listTemplates(c.scope!));
export const POST = api({ auth: "manager", body: TemplateBody, idempotent: true }, async (c) =>
  created(await createTemplate(c.scope!, c.body)),
);
