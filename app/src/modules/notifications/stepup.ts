import type { Db } from "@/shared/server/db";
import { one } from "@/shared/server/db";
import { AppError } from "@/shared/server/errors";

/**
 * Fresh verification proofs are bound to account membership, branch, intent (action) and request id; they are
 * short-lived and single-use. Missing/invalid proof → nothing is recorded.
 */
export async function consumeStepUp(
  c: Db,
  s: { org: string; branch: string; member: string },
  action: string,
  requestId: string,
  proof?: string | null,
) {
  if (!proof)
    throw new AppError("STEP_UP_REQUIRED", "این عملیات به تأیید تازه با دستگاه یا ورود مجدد نیاز دارد", {
      action,
      requestId,
    });
  const r = await one(
    c,
    `UPDATE step_up_proofs SET used_at=now(), rev=rev+1
      WHERE org=$1 AND branch=$2 AND member=$3 AND id=$4::uuid AND action=$5 AND request_id=$6 AND used_at IS NULL AND expires>now() RETURNING id`,
    [s.org, s.branch, s.member, proof, action, requestId],
  ).catch(() => undefined);
  if (!r) throw new AppError("STEP_UP_REQUIRED", "تأیید تازه نامعتبر یا منقضی است", { action, requestId });
}
