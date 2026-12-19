"use client";

import { Act } from "@/ui/client/kit";

export function RetryPay({ id }: { id: string }) {
  return (
    <Act
      path={`/api/v1/orders/${id}/pay`}
      opts={{ idem: true }}
      className="btn primary big block"
      then={(r) => location.assign((r as { redirect: string }).redirect)}
    >
      پرداخت دوباره
    </Act>
  );
}
