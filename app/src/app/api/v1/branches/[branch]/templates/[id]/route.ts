import { z } from "zod";
import { api, created, accepted, uuid, isoDate } from "@/shared/server/handler";

import { TemplateBody, archiveTemplate, updateTemplate } from "@/modules/workforce/service";
export const PUT = api(
  { auth: "manager", body: TemplateBody, idempotent: true, requireIfMatch: true },
  async (c) => updateTemplate(c.scope!, uuid.parse(c.params.id), c.body, c.ifMatch),
);
export const DELETE = api({ auth: "manager", idempotent: true }, async (c) =>
  archiveTemplate(c.scope!, uuid.parse(c.params.id)),
);
