import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    id: "/",
    name: "سرو | مدیریت کافه",
    short_name: "سرو",
    description: "برنامهٔ شیفت، کارکرد، منو و سفارش کافه",
    lang: "fa",
    dir: "rtl",
    start_url: "/launch",
    scope: "/",
    display: "standalone",
    orientation: "any",
    background_color: "#f5f7f4",
    theme_color: "#11563f",
    categories: ["business", "productivity", "food"],
    icons: [
      { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/icons/maskable-192.png", sizes: "192x192", type: "image/png", purpose: "maskable" },
      { src: "/icons/maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
    shortcuts: [
      { name: "ثبت زمان", url: "/launch?to=clock" },
      { name: "صف سفارش", url: "/launch?to=orders" },
    ],
  };
}
