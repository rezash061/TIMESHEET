import Link from "next/link";

export default function NotFound() {
  return (
    <main id="main" className="auth">
      <div className="card pad stack" style={{ textAlign: "center" }}>
        <h1>صفحه پیدا نشد</h1>
        <p>این صفحه وجود ندارد یا اجازهٔ دیدن آن را ندارید.</p>
        <Link className="btn primary" href="/launch">
          بازگشت
        </Link>
      </div>
    </main>
  );
}
