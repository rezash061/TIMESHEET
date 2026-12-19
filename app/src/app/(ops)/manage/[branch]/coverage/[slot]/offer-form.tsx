"use client";

import { useState } from "react";
import { ApiForm } from "@/ui/client/kit";
import { faHours } from "@/ui/format";

export function OfferForm({
  branch,
  slot,
  ttl,
  candidates,
}: {
  branch: string;
  slot: string;
  ttl: number;
  candidates: { id: string; name: string; after: number; max: number }[];
}) {
  const [sel, setSel] = useState<string[]>([]);
  if (!candidates.length)
    return (
      <p className="box orange">
        نیروی مجازی برای این جایگاه پیدا نشد. علت هر نفر در فهرست «افراد غیرمجاز» آمده است. جایگاه در نمای
        امروز باز می‌ماند.
      </p>
    );
  return (
    <ApiForm
      path={`/api/v1/branches/${branch}/slots/${slot}/offers`}
      opts={{ idem: true }}
      submit="ارسال پیشنهاد"
      done="پیشنهاد برای افراد انتخاب‌شده ارسال شد"
      build={(f) => {
        if (!sel.length) throw new Error("حداقل یک نفر را انتخاب کنید");
        return { persons: sel, expiresMin: Number(f.get("ttl")) };
      }}
    >
      <fieldset>
        <legend>نامزدهای مجاز (به ترتیب پیشنهاد)</legend>
        {candidates.map((c) => (
          <label key={c.id} className={`candidate ${sel.includes(c.id) ? "sel" : ""}`}>
            <input
              type="checkbox"
              checked={sel.includes(c.id)}
              onChange={(e) => setSel(e.target.checked ? [...sel, c.id] : sel.filter((x) => x !== c.id))}
            />
            <span className="grow">
              <b>{c.name}</b>
              <br />
              <small>
                {faHours(c.after)} ساعت پس از پذیرش از سقف {faHours(c.max)}
              </small>
            </span>
          </label>
        ))}
      </fieldset>
      <div className="field">
        <label htmlFor="ttl">مهلت پاسخ</label>
        <select id="ttl" name="ttl" className="input" defaultValue={String(ttl)}>
          {[30, 60, 120, 240, 720, 1440].map((m) => (
            <option key={m} value={m}>
              {m < 60
                ? `${new Intl.NumberFormat("fa-IR").format(m)} دقیقه`
                : `${new Intl.NumberFormat("fa-IR").format(m / 60)} ساعت`}
            </option>
          ))}
        </select>
        <small className="hint">
          اولین پذیرش معتبر جایگاه را پر می‌کند و بقیهٔ پیشنهادها بی‌اثر می‌شوند. مهلت از شروع شیفت جلوتر
          نمی‌رود.
        </small>
      </div>
    </ApiForm>
  );
}
