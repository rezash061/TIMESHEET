import { z } from "zod";
import { api, created, accepted, uuid, isoDate } from "@/shared/server/handler";

import { one, pool } from "@/shared/server/db";
export const GET = api({ auth: "guest", guestOptional: true }, async (c) => {
  if (!c.guest) return { session: null };
  const t = await one<{ label: string; slug: string; name: string }>(
    pool(),
    `SELECT t.label,b.slug,b.name FROM cafe_tables t JOIN branches b ON b.org=t.org AND b.id=t.branch WHERE t.org=$1 AND t.branch=$2 AND t.id=$3`,
    [c.guest.org, c.guest.branch, c.guest.desk],
  );
  const orders = await (
    await import("@/shared/server/db")
  ).q(
    pool(),
    `SELECT id,number,state,created_at AS "createdAt" FROM orders WHERE org=$1 AND branch=$2 AND guest_hash=$3 ORDER BY created_at DESC LIMIT 5`,
    [c.guest.org, c.guest.branch, c.guest.nonceHash],
  );
  return { session: { table: t?.label, slug: t?.slug, branch: t?.name, valid: !c.guest.expired }, orders };
});
