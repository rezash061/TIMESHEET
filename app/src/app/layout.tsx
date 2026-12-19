import type { Metadata, Viewport } from "next";
import localFont from "next/font/local";
import { Toaster } from "@/ui/client/kit";
import { SwRegister } from "@/ui/client/device";
import "./globals.css";

const vazirmatn = localFont({
  src: "./fonts/Vazirmatn-wght.woff2",
  weight: "100 900",
  display: "swap",
  variable: "--font-vazirmatn",
});

export const metadata: Metadata = {
  title: { default: "سرو | مدیریت کافه", template: "%s | سرو" },
  description: "برنامهٔ شیفت، کارکرد، منو و سفارش کافه در یک برنامهٔ وب",
  applicationName: "سرو",
  appleWebApp: { capable: true, title: "سرو", statusBarStyle: "default" },
  icons: { icon: "/icons/icon-192.png", apple: "/icons/apple-touch-icon.png" },
  formatDetection: { telephone: false },
};

export const viewport: Viewport = {
  themeColor: "#11563f",
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="fa" dir="rtl" className={vazirmatn.variable}>
      <body>
        <a href="#main" className="sr-only skip">
          پرش به محتوا
        </a>
        {children}
        <Toaster />
        <SwRegister />
      </body>
    </html>
  );
}
