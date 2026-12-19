"use client";

import { Act } from "@/ui/client/kit";

export function AcceptInvite({ token }: { token: string }) {
  return (
    <Act
      path="/api/v1/invites/accept"
      body={{ token }}
      opts={{ idem: true }}
      className="btn primary big block"
      then={(r) =>
        location.assign(`/api/auth/branch?branch=${(r as { branch: string }).branch}&next=/me/availability`)
      }
    >
      پیوستن به شعبه
    </Act>
  );
}
