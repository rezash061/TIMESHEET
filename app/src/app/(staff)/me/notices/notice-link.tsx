"use client";

import { call } from "@/ui/client/api";

export function NoticeLink({
  branch,
  id,
  href,
  unread,
  children,
}: {
  branch: string;
  id: string;
  href: string | null;
  unread: boolean;
  children: React.ReactNode;
}) {
  const safe = href && href.startsWith("/") && !href.startsWith("//") ? href : null;
  return (
    <a
      href={safe ?? "#"}
      className={`card pad ${unread ? "qnew" : ""}`}
      style={{ display: "block", textDecoration: "none", color: "inherit" }}
      onClick={async (e) => {
        if (!safe) e.preventDefault();
        if (unread)
          await call("POST", `/api/v1/branches/${branch}/me/notices/${id}/read`, undefined, {
            idem: true,
          }).catch(() => {});
        if (!safe) location.reload();
      }}
    >
      {unread && <span className="sr-only">خوانده‌نشده: </span>}
      {children}
    </a>
  );
}
