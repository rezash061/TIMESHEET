"use client";

import { useRouter } from "next/navigation";
import { Act } from "@/ui/client/kit";
import { Icon } from "@/ui/icons";

export function GenerateButton({
  branch,
  week,
  base,
  locked = [],
  disabled,
  label = "ساخت برنامه با چیدمان خودکار",
}: {
  branch: string;
  week: string;
  base?: string;
  locked?: string[];
  disabled?: boolean;
  label?: string;
}) {
  const router = useRouter();
  return (
    <Act
      path={`/api/v1/branches/${branch}/schedules/generate`}
      body={{ week, ...(base ? { base, lockedSlots: locked } : {}) }}
      opts={{ idem: true }}
      className="btn primary big"
      disabled={disabled}
      then={(r) => router.push(`/manage/${branch}/schedules/jobs/${(r as { id: string }).id}?week=${week}`)}
    >
      <Icon name="auto" />
      {label}
    </Act>
  );
}

export function RemindButton({ branch, members }: { branch: string; members: string[] }) {
  return (
    <Act
      path={`/api/v1/branches/${branch}/reminders`}
      body={{ members }}
      opts={{ idem: true }}
      done="یادآوری برای اعضا ارسال شد"
      className="btn outline"
    >
      <Icon name="bell" />
      یادآوری گروهی
    </Act>
  );
}
