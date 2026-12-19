// Durable job runner (same codebase). Run alongside `next start`: npm run worker
import { loadEnv } from "./env";
loadEnv();
const { drain } = await import("@/shared/server/jobs");
await import("@/modules/jobs");
const { flagMissingClockOut } = await import("@/modules/attendance/service");
let stop = false;
process.on("SIGTERM", () => (stop = true));
process.on("SIGINT", () => (stop = true));
console.log("[worker] started");
let lastFlag = 0;
while (!stop) {
  try {
    if (Date.now() - lastFlag > 60000) {
      await flagMissingClockOut();
      lastFlag = Date.now();
    }
    const n = await drain(5000);
    if (!n) await new Promise((r) => setTimeout(r, 1000));
  } catch (e) {
    console.error("[worker]", (e as Error).message);
    await new Promise((r) => setTimeout(r, 2000));
  }
}
process.exit(0);
