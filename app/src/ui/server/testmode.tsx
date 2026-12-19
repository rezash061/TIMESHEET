import { config } from "@/shared/server/config";

export function TestMode({ guest }: { guest?: boolean }) {
  if (!config().sandbox) return null;
  return (
    <div className="testmode" role="note">
      {guest
        ? "حالت آزمایشی: پرداخت شبیه‌سازی می‌شود و هیچ مبلغی از کارت شما کم نمی‌شود."
        : "نسخهٔ آزمایشی: ورود، پرداخت و اعلان‌ها شبیه‌سازی می‌شوند و پول واقعی جابه‌جا نمی‌شود."}
    </div>
  );
}
