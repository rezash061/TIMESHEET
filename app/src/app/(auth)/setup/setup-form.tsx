"use client";

import { useState } from "react";
import { ApiForm } from "@/ui/client/kit";
import { WEEKDAYS } from "@/shared/time/persian";
import { hhmmToMin } from "@/shared/time/zone";

export function SetupForm() {
  const [days, setDays] = useState<boolean[]>([true, true, true, true, true, true, true]);
  return (
    <ApiForm
      path="/api/v1/organizations"
      opts={{ idem: true }}
      submit="ساخت شعبه"
      build={(f) => {
        const open = hhmmToMin(String(f.get("open")));
        let close = hhmmToMin(String(f.get("close")));
        if (close <= open) close += 1440;
        return {
          name: f.get("name"),
          branch: {
            name: f.get("branchName"),
            slug: String(f.get("slug")).trim().toLowerCase(),
            zone: f.get("zone"),
            hours: days.flatMap((on, weekday) => (on ? [{ weekday, start: open, end: close }] : [])),
          },
        };
      }}
      then={(r) => location.assign(`/manage/${(r as { branch: string }).branch}`)}
    >
      <div className="field">
        <label htmlFor="name">نام مجموعه</label>
        <input
          id="name"
          name="name"
          className="input"
          required
          minLength={2}
          maxLength={80}
          placeholder="مثلاً کافه سرو"
        />
      </div>
      <div className="grid2">
        <div className="field">
          <label htmlFor="branchName">نام شعبه</label>
          <input
            id="branchName"
            name="branchName"
            className="input"
            required
            minLength={2}
            defaultValue="شعبهٔ مرکزی"
          />
        </div>
        <div className="field">
          <label htmlFor="slug">شناسهٔ نشانی</label>
          <input
            id="slug"
            name="slug"
            className="input"
            dir="ltr"
            required
            pattern="[a-z0-9][a-z0-9-]{2,40}"
            placeholder="my-cafe"
          />
          <small className="hint">در نشانی منوی مشتری استفاده می‌شود؛ حروف کوچک لاتین، عدد و خط تیره.</small>
        </div>
      </div>
      <div className="field">
        <label htmlFor="zone">منطقهٔ زمانی</label>
        <select id="zone" name="zone" className="input" defaultValue="Asia/Tehran">
          <option value="Asia/Tehran">تهران (Asia/Tehran)</option>
          <option value="Asia/Dubai">دبی (Asia/Dubai)</option>
          <option value="Europe/Istanbul">استانبول (Europe/Istanbul)</option>
          <option value="UTC">UTC</option>
        </select>
      </div>
      <fieldset>
        <legend>ساعت پذیرش سفارش</legend>
        <div className="grid2">
          <div className="field">
            <label htmlFor="open">شروع</label>
            <input id="open" name="open" type="time" className="input" defaultValue="08:00" required />
          </div>
          <div className="field">
            <label htmlFor="close">پایان</label>
            <input id="close" name="close" type="time" className="input" defaultValue="23:00" required />
          </div>
        </div>
        <div className="wrap mt">
          {WEEKDAYS.map((d, i) => (
            <label key={d} className="check">
              <input
                type="checkbox"
                checked={days[i]}
                onChange={(e) => setDays(days.map((v, j) => (j === i ? e.target.checked : v)))}
              />
              {d}
            </label>
          ))}
        </div>
      </fieldset>
    </ApiForm>
  );
}
