"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Icon, type IconName } from "../icons";

const ITEMS: [string, string, IconName][] = [
  ["/me", "امروز", "home"],
  ["/me/shifts", "شیفت‌ها", "cal"],
  ["/me/availability", "حضور", "clock"],
  ["/me/notices", "پیام‌ها", "bell"],
  ["/me/attendance", "کارکرد", "chart"],
];

export function StaffNav({ unread }: { unread: number }) {
  const path = usePathname();
  return (
    <nav className="bottomnav" aria-label="ناوبری کارکنان">
      {ITEMS.map(([href, label, icon]) => {
        const on = href === "/me" ? path === "/me" || path === "/me/clock" : path.startsWith(href);
        return (
          <Link key={href} href={href} aria-current={on ? "page" : undefined}>
            <Icon name={icon} />
            {label}
            {href === "/me/notices" && unread > 0 && <span className="sr-only">({unread} خوانده‌نشده)</span>}
            {href === "/me/notices" && unread > 0 && (
              <i
                className="dot"
                style={{ position: "absolute", marginRight: 22, marginTop: -26, background: "#c47a27" }}
                aria-hidden="true"
              />
            )}
          </Link>
        );
      })}
    </nav>
  );
}
