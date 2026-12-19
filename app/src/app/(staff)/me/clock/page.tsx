import { staffScope } from "@/ui/server/staff";
import { myClockState } from "@/modules/attendance/service";
import { config } from "@/shared/server/config";
import { ClockPanel } from "@/ui/client/clock";

export const metadata = { title: "ثبت زمان" };

export default async function ClockPage() {
  const { scope } = await staffScope();
  const clock = await myClockState(scope);
  return (
    <ClockPanel
      big
      branch={scope.branch}
      initial={JSON.parse(JSON.stringify(clock))}
      stepUpRequired={scope.policy.stepUp.clock}
      zone={scope.zone}
      sandbox={config().sandbox}
    />
  );
}
