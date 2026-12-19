"use client";

import { Act } from "@/ui/client/kit";

export function CancelLeave({ branch, id }: { branch: string; id: string }) {
  return (
    <Act
      method="DELETE"
      path={`/api/v1/branches/${branch}/leaves/${id}`}
      opts={{ idem: true }}
      className="btn link"
      confirm="این درخواست لغو شود؟"
      done="درخواست لغو شد"
    >
      لغو درخواست
    </Act>
  );
}
