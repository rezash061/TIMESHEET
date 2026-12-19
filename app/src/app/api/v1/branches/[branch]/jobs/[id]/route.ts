import { z } from "zod";
import { api, created, accepted, uuid, isoDate } from "@/shared/server/handler";

import { one, pool } from "@/shared/server/db";
import { notFound } from "@/shared/server/errors";
export const GET = api({ auth: "manager" }, async (c) => {
  const j = await one(
    pool(),
    `SELECT id,kind,state,attempts,created_at AS "createdAt",run_at AS "runAt",result,error FROM jobs WHERE org=$1 AND branch=$2 AND id=$3`,
    [c.scope!.org, c.scope!.branch, uuid.parse(c.params.id)],
  );
  if (!j) throw notFound("کار");
  return j;
});
