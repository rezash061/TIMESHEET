import { notFound } from "next/navigation";
import Link from "next/link";
import { pageScope, load } from "@/ui/server/page";
import { isUuid } from "@/shared/server/authorize";
import { pool } from "@/shared/server/db";
import { readTree } from "@/modules/catalog/service";
import { toman } from "@/ui/format";
import { StockToggle, PriceTool } from "./stock";

export const metadata = { title: "قیمت و موجودی" };

type It = {
  id: string;
  name: string;
  state: "available" | "soldout" | "hidden";
  rev: number;
  variants: { id: string; name: string; price: number }[];
};

export default async function Stock({ params }: { params: Promise<{ branch: string; id: string }> }) {
  const { branch, id } = await params;
  if (!isUuid(id)) notFound();
  const { scope } = await pageScope(branch, "manager");
  const t = await load(readTree(pool(), scope, id));
  return (
    <>
      <div className="title">
        <Link className="btn link" href={`/manage/${branch}/menus`}>
          ← منوها
        </Link>
        <h1>قیمت و موجودی · {t.name}</h1>
        <p>
          تغییر موجودی فوراً در منوی مشتری دیده می‌شود. سبدهای باز در زمان پرداخت دوباره قیمت‌گذاری می‌شوند.
        </p>
      </div>
      <div className="cols">
        <section className="card">
          {t.categories.map((c) => (
            <div key={c.id}>
              <div className="panelhead">
                <h2>{c.name}</h2>
              </div>
              <ul className="plain pad">
                {(c.items as unknown as It[]).map((i) => (
                  <li key={i.id} className="between task">
                    <span>
                      <b>{i.name}</b>
                      <br />
                      <small className="sub">
                        {i.variants.map((v) => `${v.name} ${toman(v.price)}`).join(" · ")}
                      </small>
                    </span>
                    <StockToggle branch={branch} id={i.id} state={i.state} rev={i.rev} />
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </section>
        <section className="card pad">
          <PriceTool branch={branch} menu={id} rev={t.rev} />
        </section>
      </div>
    </>
  );
}
