"use client";

import { Act } from "@/ui/client/kit";
import { toast } from "@/ui/client/api";

export function LeaveDecision({
  branch,
  id,
  rev,
  impact,
}: {
  branch: string;
  id: string;
  rev: number;
  impact: number;
}) {
  const path = `/api/v1/branches/${branch}/leaves/${id}/decision`;
  return (
    <div className="row wrap">
      <Act
        path={path}
        body={{ approve: true }}
        opts={{ idem: true, rev }}
        className="btn primary"
        confirm={
          impact
            ? "با تأیید، شیفت‌های آیندهٔ این عضو در بازه آزاد می‌شوند و برای پر کردن آن‌ها پیشنهاد جایگزینی لازم است. ادامه می‌دهید؟"
            : undefined
        }
        then={(r) => {
          const o = r as { opened: string[]; running: string[] };
          toast(
            o.opened.length
              ? `مرخصی تأیید شد؛ ${new Intl.NumberFormat("fa-IR").format(o.opened.length)} جایگاه باز شد`
              : "مرخصی تأیید شد",
          );
          if (o.opened[0]) location.assign(`/manage/${branch}/coverage/${o.opened[0]}`);
          else location.reload();
        }}
      >
        تأیید مرخصی
      </Act>
      <Act
        path={path}
        body={{ approve: false }}
        opts={{ idem: true, rev }}
        className="btn outline"
        done="درخواست رد شد"
      >
        رد درخواست
      </Act>
    </div>
  );
}
