import { z } from "zod";
import { api, created, accepted, uuid, isoDate } from "@/shared/server/handler";

import { createTable, listTables } from "@/modules/catalog/service";
export const GET = api({ auth: "manager" }, async (c) => listTables(c.scope!));
export const POST = api(
  { auth: "manager", body: z.object({ label: z.string().trim().min(1).max(20) }), idempotent: true },
  async (c) => created(await createTable(c.scope!, c.body.label)),
);
