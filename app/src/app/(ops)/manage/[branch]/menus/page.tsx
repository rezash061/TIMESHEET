import Link from "next/link";
import { pageScope } from "@/ui/server/page";
import { listMenus } from "@/modules/catalog/service";
import { faDigits, faDateTime } from "@/ui/format";
import { NewMenu } from "./new-menu";

export const metadata = { title: "منوها" };

type Menu = {
  id: string;
  name: string;
  state: string;
  version: number;
  items: number;
  soldout: number;
  publishedAt: string | null;
  createdAt: string;
};
const STATE: Record<string, [string, string]> = {
  draft: ["پیش‌نویس", "orange"],
  published: ["منتشر شده", "green"],
  archived: ["بایگانی", "gray"],
};

export default async function Menus({ params }: { params: Promise<{ branch: string }> }) {
  const { branch } = await params;
  const { scope } = await pageScope(branch, "manager");
  const menus = (await listMenus(scope)) as Menu[];
  const base = `/manage/${branch}`;
  return (
    <>
      <div className="between title">
        <div>
          <h1>منو و فروش</h1>
          <p>
            ساختار منوی منتشرشده ثابت می‌ماند؛ برای تغییر ساختار از آن پیش‌نویس بسازید. موجودی و قیمت بدون
            انتشار دوباره تغییر می‌کنند.
          </p>
        </div>
        <div className="row wrap">
          <Link className="btn outline" href={`${base}/tables`}>
            میزها و QR
          </Link>
          <NewMenu branch={branch} />
        </div>
      </div>
      {menus.length === 0 ? (
        <section className="card pad">
          <p className="empty">هنوز منویی نساخته‌اید. با «منوی تازه» شروع کنید.</p>
        </section>
      ) : (
        <div className="grid2">
          {menus.map((m) => (
            <section key={m.id} className="card pad stack-s">
              <div className="between">
                <h2>
                  {m.name} <small className="sub">نسخهٔ {faDigits(m.version)}</small>
                </h2>
                <span className={`badge ${STATE[m.state][1]}`}>{STATE[m.state][0]}</span>
              </div>
              <small className="sub">
                {faDigits(m.items)} آیتم{m.soldout ? ` · ${faDigits(m.soldout)} ناموجود` : ""} ·{" "}
                {faDateTime(m.publishedAt ?? m.createdAt, scope.zone)}
              </small>
              <div className="row wrap">
                <Link className="btn outline" href={`${base}/menus/${m.id}`}>
                  {m.state === "draft" ? "ویرایش" : "مشاهده"}
                </Link>
                {m.state !== "archived" && (
                  <Link className="btn outline" href={`${base}/menus/${m.id}/stock`}>
                    قیمت و موجودی
                  </Link>
                )}
                {m.state !== "draft" && <NewMenu branch={branch} source={m.id} name={m.name} />}
              </div>
            </section>
          ))}
        </div>
      )}
    </>
  );
}
