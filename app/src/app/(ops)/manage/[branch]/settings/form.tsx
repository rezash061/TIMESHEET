"use client";

import { useState } from "react";
import { ApiForm } from "@/ui/client/kit";
import { WEEKDAYS } from "@/shared/time/persian";

type Win = { weekday: number; start: number; end: number };
export type Settings = {
  name: string;
  zone: string;
  hours: Win[];
  address: string | null;
  phone: string | null;
  ordering: boolean;
  rev: number;
  theme: { color?: string };
  policy: {
    weekStart: number;
    cutoffMin: number;
    defaultRestMin: number;
    offerTtlMin: number;
    stepUp: { clock: boolean; refund: boolean };
    hardNight: [number, number];
  };
  readiness: { menu: boolean; tables: boolean; paymentTest: boolean; team: boolean; templates: boolean };
};

const hm = (m: number) =>
  `${String(Math.floor((m % 1440) / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
const mins = (s: string) => {
  const [h, m] = s.split(":").map(Number);
  return h * 60 + m;
};

export function SettingsForm({ branch, s }: { branch: string; s: Settings }) {
  const [hours, setHours] = useState<Win[]>(s.hours);
  return (
    <ApiForm
      method="PUT"
      path={`/api/v1/branches/${branch}/settings`}
      opts={{ idem: true, rev: s.rev }}
      submit="ذخیرهٔ تنظیمات"
      done="تنظیمات ذخیره شد"
      build={(f) => ({
        name: f.get("name"),
        zone: f.get("zone"),
        hours,
        address: f.get("address") ?? "",
        phone: f.get("phone") ?? "",
        ordering: f.get("ordering") === "on",
        theme: { color: f.get("color") },
        policy: {
          weekStart: Number(f.get("weekStart")),
          cutoffMin: Number(f.get("cutoff")) * 60,
          defaultRestMin: Number(f.get("rest")) * 60,
          offerTtlMin: Number(f.get("ttl")),
          stepUp: { clock: f.get("suClock") === "on", refund: f.get("suRefund") === "on" },
        },
      })}
      then={() => location.reload()}
    >
      <div className="grid2">
        <div className="field">
          <label htmlFor="name">نام شعبه</label>
          <input id="name" name="name" className="input" defaultValue={s.name} required />
        </div>
        <div className="field">
          <label htmlFor="zone">منطقهٔ زمانی</label>
          <input id="zone" name="zone" className="input" dir="ltr" defaultValue={s.zone} required />
        </div>
        <div className="field">
          <label htmlFor="address">نشانی</label>
          <input id="address" name="address" className="input" defaultValue={s.address ?? ""} />
        </div>
        <div className="field">
          <label htmlFor="phone">تلفن</label>
          <input id="phone" name="phone" className="input" dir="ltr" defaultValue={s.phone ?? ""} />
        </div>
      </div>
      <fieldset>
        <legend>ساعت پذیرش سفارش</legend>
        {hours.map((w, i) => (
          <div key={i} className="hoursrow">
            <select
              aria-label="روز"
              className="input"
              value={w.weekday}
              onChange={(e) =>
                setHours(hours.map((x, j) => (j === i ? { ...x, weekday: Number(e.target.value) } : x)))
              }
            >
              {WEEKDAYS.map((d, k) => (
                <option key={d} value={k}>
                  {d}
                </option>
              ))}
            </select>
            <input
              aria-label="از"
              type="time"
              className="input"
              value={hm(w.start)}
              onChange={(e) =>
                setHours(hours.map((x, j) => (j === i ? { ...x, start: mins(e.target.value) } : x)))
              }
            />
            <input
              aria-label="تا"
              type="time"
              className="input"
              value={hm(w.end)}
              onChange={(e) =>
                setHours(
                  hours.map((x, j) =>
                    j === i
                      ? {
                          ...x,
                          end:
                            mins(e.target.value) <= x.start
                              ? mins(e.target.value) + 1440
                              : mins(e.target.value),
                        }
                      : x,
                  ),
                )
              }
            />
            <button
              type="button"
              className="btn link"
              aria-label="حذف"
              onClick={() => setHours(hours.filter((_, j) => j !== i))}
            >
              ✕
            </button>
          </div>
        ))}
        <button
          type="button"
          className="btn link"
          onClick={() => setHours([...hours, { weekday: 0, start: 480, end: 1380 }])}
        >
          ＋ بازه
        </button>
      </fieldset>
      <fieldset>
        <legend>قواعد کاری</legend>
        <div className="grid2">
          <div className="field">
            <label htmlFor="weekStart">شروع هفته</label>
            <select id="weekStart" name="weekStart" className="input" defaultValue={s.policy.weekStart}>
              {WEEKDAYS.map((d, k) => (
                <option key={d} value={k}>
                  {d}
                </option>
              ))}
            </select>
          </div>
          <div className="field">
            <label htmlFor="cutoff">مرز روز کاری (ساعت بامداد)</label>
            <input
              id="cutoff"
              name="cutoff"
              type="number"
              min={0}
              max={12}
              className="input"
              defaultValue={s.policy.cutoffMin / 60}
            />
          </div>
          <div className="field">
            <label htmlFor="rest">حداقل استراحت پیش‌فرض (ساعت)</label>
            <input
              id="rest"
              name="rest"
              type="number"
              min={0}
              max={24}
              className="input"
              defaultValue={s.policy.defaultRestMin / 60}
            />
          </div>
          <div className="field">
            <label htmlFor="ttl">مهلت پیش‌فرض پیشنهاد (دقیقه)</label>
            <input
              id="ttl"
              name="ttl"
              type="number"
              min={5}
              max={10080}
              className="input"
              defaultValue={s.policy.offerTtlMin}
            />
          </div>
        </div>
        <label className="check">
          <input type="checkbox" name="suClock" defaultChecked={s.policy.stepUp.clock} /> ثبت زمان با احراز
          دوباره
        </label>
        <label className="check">
          <input type="checkbox" name="suRefund" defaultChecked={s.policy.stepUp.refund} /> تأیید استرداد با
          احراز دوباره
        </label>
      </fieldset>
      <div className="grid2">
        <div className="field">
          <label htmlFor="color">رنگ منوی مشتری</label>
          <input
            id="color"
            name="color"
            type="color"
            className="input"
            defaultValue={s.theme?.color ?? "#11563f"}
          />
        </div>
        <label className="check">
          <input type="checkbox" name="ordering" defaultChecked={s.ordering} /> سفارش‌گیری با QR فعال است
        </label>
      </div>
    </ApiForm>
  );
}
