import { Logo } from "@/ui/icons";

export const metadata = { title: "بدون اتصال" };
export const dynamic = "force-static";

export default function Offline() {
  return (
    <main id="main" className="auth">
      <div className="card pad stack" style={{ textAlign: "center" }}>
        <div>
          <Logo size={48} />
        </div>
        <h1>اتصال برقرار نیست</h1>
        <p>
          برای دیدن داده‌های تازه، ثبت زمان، سفارش یا پرداخت به اینترنت نیاز است. هیچ عملیاتی در حالت بدون
          اتصال ثبت یا در صف گذاشته نمی‌شود.
        </p>
        <a className="btn primary" href="/launch">
          تلاش دوباره
        </a>
      </div>
    </main>
  );
}
