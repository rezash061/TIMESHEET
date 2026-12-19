"use client";

import { Act } from "@/ui/client/kit";
import { toast } from "@/ui/client/api";

export function OfferReply({ branch, id }: { branch: string; id: string }) {
  const path = `/api/v1/branches/${branch}/offers/${id}/reply`;
  return (
    <div className="actions">
      <Act
        path={path}
        body={{ accept: true }}
        opts={{ idem: true }}
        className="btn primary big"
        then={() => {
          toast("شیفت به برنامهٔ شما اضافه شد");
          location.assign("/me/shifts");
        }}
      >
        پذیرش شیفت
      </Act>
      <Act
        path={path}
        body={{ accept: false }}
        opts={{ idem: true }}
        className="btn outline big"
        done="پیشنهاد رد شد"
      >
        نمی‌توانم
      </Act>
    </div>
  );
}
