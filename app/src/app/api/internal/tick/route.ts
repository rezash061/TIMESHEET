import { api } from "@/shared/server/handler";
import { drain } from "@/shared/server/jobs";
import "@/modules/jobs";
import { flagMissingClockOut } from "@/modules/attendance/service";
// Authenticated scheduler entry point. The time budget stays below typical host execution limits.
export const POST = api({ auth: "internal" }, async () => {
  const flagged = await flagMissingClockOut();
  const processed = await drain(Number(process.env.TICK_BUDGET_MS ?? 25000));
  return { processed, flagged: flagged.length };
});
