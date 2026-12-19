import { requireSession } from "@/ui/server/page";
import { Logo } from "@/ui/icons";
import { SetupForm } from "./setup-form";

export const metadata = { title: "راه‌اندازی مجموعه" };

export default async function Setup() {
  await requireSession();
  return (
    <main id="main" className="auth">
      <div className="card pad stack">
        <div className="row">
          <Logo size={40} />
          <div>
            <h1>راه‌اندازی مجموعه</h1>
            <p className="sub">
              پس از ساخت شعبه، دو مسیر «دعوت تیم» و «ساخت منو» را از نمای امروز ادامه می‌دهید.
            </p>
          </div>
        </div>
        <SetupForm />
      </div>
    </main>
  );
}
