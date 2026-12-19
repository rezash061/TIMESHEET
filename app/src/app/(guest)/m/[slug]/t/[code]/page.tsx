import { peekTable } from "@/modules/ordering/service";
import { load } from "@/ui/server/page";
import { faDigits } from "@/ui/format";
import { ConfirmTable } from "./confirm";

export const metadata = { title: "تأیید میز", referrer: "no-referrer" };

export default async function TablePage({ params }: { params: Promise<{ slug: string; code: string }> }) {
  const { slug, code } = await params;
  const r = await load(peekTable(slug, code));
  return (
    <div className="stack" style={{ paddingTop: 32 }}>
      <h1>{r.branch.name}</h1>
      {r.table ? (
        <section className="card pad stack" style={{ textAlign: "center" }}>
          <p>سفارش شما برای این میز ثبت می‌شود:</p>
          <div className="tablebig" aria-label={`میز ${r.table}`}>
            {faDigits(r.table)}
          </div>
          <ConfirmTable slug={slug} code={code} />
          <p className="sub">اگر شمارهٔ میز درست نیست، QR روی میز خودتان را اسکن کنید.</p>
        </section>
      ) : (
        <section className="card pad stack">
          <p className="banner err">
            این QR معتبر نیست یا تعویض شده است. QR روی میز را دوباره اسکن کنید یا از کارکنان کمک بخواهید.
          </p>
          <a className="btn outline" href={`/m/${slug}`}>
            مرور منو بدون ثبت سفارش
          </a>
        </section>
      )}
    </div>
  );
}
