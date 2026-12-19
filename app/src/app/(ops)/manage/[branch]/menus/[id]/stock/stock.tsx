"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { call, errorText, toast } from "@/ui/client/api";
import { formatToman } from "@/shared/money/amount";

export function StockToggle({
  branch,
  id,
  state,
  rev,
}: {
  branch: string;
  id: string;
  state: string;
  rev: number;
}) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  return (
    <select
      className="input"
      style={{ width: "auto" }}
      aria-label="وضعیت موجودی"
      value={state}
      disabled={busy}
      onChange={async (e) => {
        setBusy(true);
        try {
          await call(
            "PATCH",
            `/api/v1/branches/${branch}/items/${id}`,
            { state: e.target.value },
            { idem: true, rev },
          );
          toast("وضعیت به‌روز شد");
          router.refresh();
        } catch (x) {
          toast(errorText(x), "err");
        } finally {
          setBusy(false);
        }
      }}
    >
      <option value="available">موجود</option>
      <option value="soldout">ناموجود</option>
      <option value="hidden">پنهان</option>
    </select>
  );
}

type Diff = { variant: string; item: string; name: string; before: number; after: number };

export function PriceTool({ branch, menu, rev }: { branch: string; menu: string; rev: number }) {
  const router = useRouter();
  const [pct, setPct] = useState("10");
  const [round, setRound] = useState("10000");
  const [prev, setPrev] = useState<{ rev: number; diff: Diff[] } | null>(null);
  const [busy, setBusy] = useState(false);
  const body = (apply: boolean, menuRev: number) => ({
    apply,
    percent: Number(pct),
    roundTo: Number(round),
    menuRev,
    changes: [],
  });
  return (
    <div className="stack">
      <h2>تغییر گروهی قیمت</h2>
      <div className="grid2">
        <div className="field">
          <label htmlFor="pct">درصد تغییر</label>
          <input
            id="pct"
            type="number"
            min={-90}
            max={300}
            className="input"
            value={pct}
            onChange={(e) => (setPct(e.target.value), setPrev(null))}
          />
        </div>
        <div className="field">
          <label htmlFor="round">گرد کردن به (ریال)</label>
          <select
            id="round"
            className="input"
            value={round}
            onChange={(e) => (setRound(e.target.value), setPrev(null))}
          >
            <option value="10000">۱٬۰۰۰ تومان</option>
            <option value="50000">۵٬۰۰۰ تومان</option>
            <option value="100000">۱۰٬۰۰۰ تومان</option>
          </select>
        </div>
      </div>
      <button
        className="btn outline"
        disabled={busy}
        onClick={async () => {
          setBusy(true);
          try {
            setPrev(
              await call("POST", `/api/v1/branches/${branch}/menus/${menu}/prices`, body(false, rev), {
                idem: true,
              }),
            );
          } catch (x) {
            toast(errorText(x), "err");
          } finally {
            setBusy(false);
          }
        }}
      >
        پیش‌نمایش
      </button>
      {prev && (
        <>
          <div className="tablewrap">
            <table className="t">
              <thead>
                <tr>
                  <th>آیتم</th>
                  <th>قبل</th>
                  <th>بعد</th>
                </tr>
              </thead>
              <tbody>
                {prev.diff.map((d) => (
                  <tr key={d.variant}>
                    <td>
                      {d.item} · {d.name}
                    </td>
                    <td>{formatToman(d.before)}</td>
                    <td>{formatToman(d.after)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <button
            className="btn primary"
            disabled={busy || prev.diff.length === 0}
            onClick={async () => {
              setBusy(true);
              try {
                await call("POST", `/api/v1/branches/${branch}/menus/${menu}/prices`, body(true, prev.rev), {
                  idem: true,
                });
                toast("قیمت‌ها اعمال شد");
                setPrev(null);
                router.refresh();
              } catch (x) {
                toast(errorText(x), "err");
              } finally {
                setBusy(false);
              }
            }}
          >
            اعمال {new Intl.NumberFormat("fa-IR").format(prev.diff.length)} تغییر
          </button>
        </>
      )}
    </div>
  );
}
