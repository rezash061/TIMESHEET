"use client";

import { Act } from "@/ui/client/kit";

export function NewMenu({ branch, source, name }: { branch: string; source?: string; name?: string }) {
  return (
    <Act
      path={`/api/v1/branches/${branch}/menus`}
      body={{ name: name ?? "منوی اصلی", source: source ?? null }}
      opts={{ idem: true }}
      className={source ? "btn link" : "btn primary"}
      then={(r) => location.assign(`/manage/${branch}/menus/${(r as { id: string }).id}`)}
    >
      {source ? "پیش‌نویس از این نسخه" : "＋ منوی تازه"}
    </Act>
  );
}
