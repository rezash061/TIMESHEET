import { z } from "zod";
import { api, created, accepted, uuid, isoDate } from "@/shared/server/handler";

import { myBranches } from "@/shared/server/authorize";
import { pool } from "@/shared/server/db";
export const GET = api({ auth: "session" }, async (c) => ({
  account: { id: c.session!.account, name: c.session!.displayName },
  branches: await myBranches(pool(), c.session!.account),
}));
