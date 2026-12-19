import { z } from "zod";
import { api, created, accepted, uuid, isoDate } from "@/shared/server/handler";

import { stepUpOptions, stepUpSandbox, stepUpVerify } from "@/modules/identity/service";
const Body = z.discriminatedUnion("phase", [
  z.object({
    phase: z.literal("options"),
    action: z.enum(["clock.in", "clock.breakStart", "clock.breakEnd", "clock.out", "refund.confirm"]),
    requestId: uuid,
  }),
  z.object({ phase: z.literal("verify"), challengeId: uuid, response: z.any() }),
  z.object({
    phase: z.literal("sandbox"),
    action: z.enum(["clock.in", "clock.breakStart", "clock.breakEnd", "clock.out", "refund.confirm"]),
    requestId: uuid,
  }),
]);
export const POST = api({ auth: "member", body: Body, rate: { limit: 30, windowSec: 300 } }, async (c) => {
  const b = c.body;
  if (b.phase === "options") return stepUpOptions(c.scope!, b.action, b.requestId);
  if (b.phase === "verify") return stepUpVerify(c.scope!, b.challengeId, b.response);
  return stepUpSandbox(c.scope!, b.action, b.requestId);
});
