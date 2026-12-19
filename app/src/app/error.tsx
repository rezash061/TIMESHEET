"use client";

export default function ErrorPage({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <main id="main" className="auth">
      <div className="card pad stack" style={{ textAlign: "center" }}>
        <h1>خطایی رخ داد</h1>
        <p>درخواست کامل نشد. دوباره تلاش کنید؛ اگر تکرار شد، با مدیر سامانه تماس بگیرید.</p>
        <button className="btn primary" onClick={reset}>
          تلاش دوباره
        </button>
      </div>
    </main>
  );
}
