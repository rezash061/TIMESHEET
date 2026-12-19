import { z } from "zod";
import { api, created, accepted, uuid, isoDate } from "@/shared/server/handler";

import { createMenu, listMenus } from "@/modules/catalog/service";
export const GET = api({ auth: "member", perm: "catalog.availability" }, async (c) => listMenus(c.scope!));
export const POST = api(
  {
    auth: "manager",
    body: z.object({ name: z.string().trim().min(1).max(60), source: uuid.nullable().optional() }),
    idempotent: true,
  },
  async (c) => created(await createMenu(c.scope!, c.body)),
);
