"use client";

import { useState } from "react";
import { ApiForm, Act } from "@/ui/client/kit";
import { WEEKDAYS } from "@/shared/time/persian";
import type { Period } from "@/ui/server/rules";

type R = { mode: "weekday" | "day"; weekday: number; day: string; start: string; end: string; kind: string };
const hm = (m: number) =>
  `${String(Math.floor((m % 1440) / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
const mins = (s: string) => {
  const [h, m] = s.split(":").map(Number);
  return h * 60 + m;
};

export function PeriodForm({
  branch,
  period,
  defaultFrom,
  defaultUntil,
}: {
  branch: string;
  period?: Period;
  defaultFrom: string;
  defaultUntil: string;
}) {
  const [rules, setRules] = useState<R[]>(
    period?.rules.map((r) => ({
      mode: r.day ? "day" : "weekday",
      weekday: r.weekday ?? 0,
      day: r.day ?? defaultFrom,
      start: hm(r.start),
      end: r.end >= 1440 && r.start === 0 ? "00:00" : hm(r.end),
      kind: r.kind,
    })) ?? [],
  );
  const set = (i: number, patch: Partial<R>) =>
    setRules(rules.map((r, j) => (j === i ? { ...r, ...patch } : r)));
  return (
    <>
      <ApiForm
        method={period ? "PUT" : "POST"}
        path={`/api/v1/branches/${branch}/me/availability${period ? `/${period.id}` : ""}`}
        opts={{ idem: true, rev: period?.rev }}
        submit="ذخیره"
        done="دورهٔ حضور ذخیره شد"
        then={() => location.assign("/me/availability")}
        build={(f) => ({
          from: f.get("from"),
          until: f.get("until"),
          defaultOpen: f.get("defaultOpen") === "1",
          label: String(f.get("label") ?? ""),
          confirm: f.get("confirm") === "on",
          rules: rules.map((r) => {
            const s = mins(r.start);
            let e = mins(r.end);
            if (e <= s) e += 1440;
            return {
              weekday: r.mode === "weekday" ? r.weekday : null,
              day: r.mode === "day" ? r.day : null,
              start: s,
              end: e,
              kind: r.kind,
              template: null,
            };
          }),
        })}
      >
        <div className="grid2">
          <div className="field">
            <label htmlFor="from">از</label>
            <input
              id="from"
              name="from"
              type="date"
              className="input"
              required
              defaultValue={period?.from ?? defaultFrom}
            />
          </div>
          <div className="field">
            <label htmlFor="until">تا (بدون احتساب)</label>
            <input
              id="until"
              name="until"
              type="date"
              className="input"
              required
              defaultValue={period?.until ?? defaultUntil}
            />
          </div>
        </div>
        <div className="field">
          <label htmlFor="label">عنوان</label>
          <input
            id="label"
            name="label"
            className="input"
            maxLength={60}
            defaultValue={period?.label ?? "فصل جاری"}
          />
        </div>
        <fieldset>
          <legend>حالت پیش‌فرض</legend>
          <label className="check">
            <input type="radio" name="defaultOpen" value="1" defaultChecked={period?.defaultOpen ?? true} />{" "}
            همه‌وقت آزادم، مگر قاعدهٔ «ناممکن»
          </label>
          <label className="check">
            <input
              type="radio"
              name="defaultOpen"
              value="0"
              defaultChecked={period ? !period.defaultOpen : false}
            />{" "}
            فقط زمان‌های «آزاد» را می‌توانم
          </label>
        </fieldset>
        <fieldset>
          <legend>قاعده‌ها</legend>
          {rules.map((r, i) => (
            <div key={i} className="box gray stack-s">
              <div className="row wrap">
                <select
                  aria-label="نوع روز"
                  className="input"
                  value={r.mode}
                  onChange={(e) => set(i, { mode: e.target.value as R["mode"] })}
                  style={{ width: "auto" }}
                >
                  <option value="weekday">هر هفته</option>
                  <option value="day">یک تاریخ</option>
                </select>
                {r.mode === "weekday" ? (
                  <select
                    aria-label="روز هفته"
                    className="input"
                    value={r.weekday}
                    onChange={(e) => set(i, { weekday: Number(e.target.value) })}
                    style={{ width: "auto" }}
                  >
                    {WEEKDAYS.map((d, k) => (
                      <option key={d} value={k}>
                        {d}
                      </option>
                    ))}
                  </select>
                ) : (
                  <input
                    aria-label="تاریخ"
                    type="date"
                    className="input"
                    value={r.day}
                    onChange={(e) => set(i, { day: e.target.value })}
                    style={{ width: "auto" }}
                  />
                )}
                <select
                  aria-label="وضعیت"
                  className="input"
                  value={r.kind}
                  onChange={(e) => set(i, { kind: e.target.value })}
                  style={{ width: "auto" }}
                >
                  <option value="allow">آزاد</option>
                  <option value="deny">ناممکن</option>
                  <option value="prefer">ترجیح می‌دهم</option>
                  <option value="avoid">ترجیح نمی‌دهم</option>
                </select>
              </div>
              <div className="row wrap">
                <label className="row">
                  از{" "}
                  <input
                    type="time"
                    className="input"
                    value={r.start}
                    onChange={(e) => set(i, { start: e.target.value })}
                  />
                </label>
                <label className="row">
                  تا{" "}
                  <input
                    type="time"
                    className="input"
                    value={r.end}
                    onChange={(e) => set(i, { end: e.target.value })}
                  />
                </label>
                <button
                  type="button"
                  className="btn link"
                  onClick={() => setRules(rules.filter((_, j) => j !== i))}
                >
                  حذف
                </button>
              </div>
            </div>
          ))}
          <button
            type="button"
            className="btn outline"
            onClick={() =>
              setRules([
                ...rules,
                { mode: "weekday", weekday: 6, day: defaultFrom, start: "00:00", end: "00:00", kind: "deny" },
              ])
            }
          >
            ＋ قاعده
          </button>
          <small className="hint">
            «تا ۰۰:۰۰» یعنی تا پایان روز؛ بازهٔ گذرنده از نیمه‌شب خودکار به روز بعد ادامه می‌یابد.
          </small>
        </fieldset>
        <label className="check">
          <input type="checkbox" name="confirm" defaultChecked={period?.confirmed ?? true} /> این پاسخ را
          تأیید می‌کنم تا در چیدمان استفاده شود
        </label>
      </ApiForm>
      {period && (
        <Act
          method="DELETE"
          path={`/api/v1/branches/${branch}/me/availability/${period.id}`}
          opts={{ idem: true }}
          className="btn link"
          confirm="این دوره حذف شود؟"
          then={() => location.assign("/me/availability")}
        >
          حذف دوره
        </Act>
      )}
    </>
  );
}
