import { notFound } from "next/navigation";
import { config } from "@/shared/server/config";
import { sandboxTxn } from "@/modules/payments/service";
import { AppError } from "@/shared/server/errors";
import { toman, faDigits } from "@/ui/format";
import { Decide } from "./decide";

export const metadata = { title: "درگاه آزمایشی", robots: { index: false } };

export default async function SandboxGateway({ params }: { params: Promise<{ ref: string }> }) {
  if (!config().sandbox) notFound();
  const { ref } = await params;
  const t = await sandboxTxn(ref).catch((e) => {
    if (e instanceof AppError) notFound();
    throw e;
  });
  return (
    <div className="stack" style={{ paddingTop: 24 }}>
      <section className="card pad stack" style={{ borderTop: "6px solid #3b2f00" }}>
        <h1>درگاه پرداخت آزمایشی</h1>
        <p className="banner warn">
          این صفحه شبیه‌ساز درگاه است. کارت واقعی نخواهید و هیچ پولی جابه‌جا نمی‌شود.
        </p>
        <div className="between">
          <span>
            {t.branch} · سفارش #{faDigits(t.number ?? 0)}
          </span>
          <b>{toman(t.amount)}</b>
        </div>
        {t.status === "created" || t.status === "pending" ? (
          <Decide ref_={ref} />
        ) : (
          <p className="sub">این تراکنش نهایی شده است ({t.status}).</p>
        )}
      </section>
    </div>
  );
}
