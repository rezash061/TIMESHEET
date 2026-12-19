"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import { Icon, type IconName } from "../icons";
import { Dialog } from "./kit";

type Item = { href: string; label: string; icon: IconName; count?: number };

export function ManagerNav({ base, gaps }: { base: string; gaps: number }) {
  const path = usePathname();
  const daily: Item[] = [
    { href: "", label: "امروز", icon: "home" },
    { href: "/schedules", label: "برنامهٔ شیفت‌ها", icon: "cal", count: gaps },
    { href: "/team", label: "تیم و کارکرد", icon: "team" },
    { href: "/orders", label: "سفارش‌ها", icon: "order" },
  ];
  const biz: Item[] = [
    { href: "/menus", label: "منو و فروش", icon: "cup" },
    { href: "/reports", label: "گزارش‌ها", icon: "chart" },
  ];
  const isOn = (h: string) =>
    h === ""
      ? path === base
      : path.startsWith(base + h) ||
        (h === "/schedules" && path.startsWith(base + "/calendar")) ||
        (h === "/team" && /\/(leaves|attendance|coverage)/.test(path)) ||
        (h === "/menus" && path.startsWith(base + "/tables"));
  const link = (i: Item) => (
    <Link
      key={i.href}
      href={base + i.href}
      className={`btn nav ${isOn(i.href) ? "on" : ""}`}
      aria-current={isOn(i.href) ? "page" : undefined}
      title={i.label}
    >
      <Icon name={i.icon} />
      <span className="navtext">{i.label}</span>
      {!!i.count && <b className="count">{new Intl.NumberFormat("fa-IR").format(i.count)}</b>}
    </Link>
  );
  return (
    <>
      <div className="navlabel">مدیریت روزانه</div>
      {daily.map(link)}
      <div className="navlabel">کسب‌وکار</div>
      {biz.map(link)}
      <div className="grow" />
      {link({ href: "/settings", label: "تنظیمات", icon: "gear" })}
    </>
  );
}

export function PhoneNav({ base }: { base: string }) {
  const path = usePathname();
  const [more, setMore] = useState(false);
  const items: Item[] = [
    { href: "", label: "امروز", icon: "home" },
    { href: "/schedules", label: "شیفت‌ها", icon: "cal" },
    { href: "/orders", label: "سفارش‌ها", icon: "order" },
  ];
  const extra: Item[] = [
    { href: "/team", label: "تیم و کارکرد", icon: "team" },
    { href: "/leaves", label: "مرخصی و پوشش", icon: "cal" },
    { href: "/attendance", label: "کارکرد و اصلاحات", icon: "clock" },
    { href: "/menus", label: "منو و فروش", icon: "cup" },
    { href: "/tables", label: "میزها و QR", icon: "qr" },
    { href: "/reports", label: "گزارش‌ها", icon: "chart" },
    { href: "/settings", label: "تنظیمات", icon: "gear" },
    { href: "/account", label: "حساب و دستگاه", icon: "user" },
  ];
  return (
    <nav className="phone-nav" aria-label="ناوبری اصلی">
      {items.map((i) => {
        const on = i.href === "" ? path === base : path.startsWith(base + i.href);
        return (
          <Link key={i.href} href={base + i.href} aria-current={on ? "page" : undefined}>
            <Icon name={i.icon} />
            {i.label}
          </Link>
        );
      })}
      <button type="button" onClick={() => setMore(true)}>
        <Icon name="more" />
        بیشتر
      </button>
      <Dialog open={more} onClose={() => setMore(false)} title="بیشتر">
        {extra.map((i) => (
          <Link key={i.href} className="candidate" href={base + i.href} onClick={() => setMore(false)}>
            <span className="ic">
              <Icon name={i.icon} />
            </span>
            {i.label}
          </Link>
        ))}
      </Dialog>
    </nav>
  );
}
