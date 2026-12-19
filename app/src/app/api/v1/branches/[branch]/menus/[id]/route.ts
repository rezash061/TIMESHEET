import { z } from "zod";
import { api, created, accepted, uuid, isoDate } from "@/shared/server/handler";

import { MenuTree, putMenu, readTree } from "@/modules/catalog/service";
import { pool } from "@/shared/server/db";
export const GET = api({ auth: "member", perm: "catalog.availability" }, async (c) =>
  readTree(pool(), c.scope!, uuid.parse(c.params.id)),
);
export const PUT = api(
  { auth: "manager", body: MenuTree, idempotent: true, requireIfMatch: true },
  async (c) => putMenu(c.scope!, uuid.parse(c.params.id), c.body, c.ifMatch),
);
