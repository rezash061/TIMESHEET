"use client";

import { Act } from "@/ui/client/kit";

export function ApproveEntry({ branch, id, rev }: { branch: string; id: string; rev: number }) {
  return (
    <Act
      path={`/api/v1/branches/${branch}/attendance/${id}/approve`}
      opts={{ idem: true, rev }}
      className="btn link"
      done="رکورد تأیید شد"
    >
      تأیید
    </Act>
  );
}

export function DecideCorrection({ branch, id, rev }: { branch: string; id: string; rev: number }) {
  const path = `/api/v1/branches/${branch}/corrections/${id}/decision`;
  return (
    <div className="row">
      <Act
        path={path}
        body={{ approve: true }}
        opts={{ idem: true, rev }}
        className="btn primary"
        done="اصلاح تأیید شد"
      >
        تأیید اصلاح
      </Act>
      <Act
        path={path}
        body={{ approve: false }}
        opts={{ idem: true, rev }}
        className="btn outline"
        done="اصلاح رد شد"
      >
        رد
      </Act>
    </div>
  );
}
