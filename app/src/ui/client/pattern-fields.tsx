"use client";

import { useState } from "react";

export type Need = { skill: string; qty: number };

/** Shared shift-pattern inputs: label, start/end, next-day, break and per-skill headcount. */
export function PatternFields({
  skills,
  init,
  prefix = "",
}: {
  skills: { id: string; name: string }[];
  init?: { label: string; starts: string; ends: string; nextDay: boolean; breakMin: number; needs: Need[] };
  prefix?: string;
}) {
  const [needs, setNeeds] = useState<Need[]>(
    init?.needs?.length ? init.needs : [{ skill: skills[0]?.id ?? "", qty: 1 }],
  );
  const id = (n: string) => `${prefix}${n}`;
  return (
    <>
      <div className="field">
        <label htmlFor={id("label")}>عنوان نوبت</label>
        <input
          id={id("label")}
          name="label"
          className="input"
          required
          maxLength={40}
          defaultValue={init?.label ?? "صبح"}
        />
      </div>
      <div className="grid3">
        <div className="field">
          <label htmlFor={id("starts")}>شروع</label>
          <input
            id={id("starts")}
            name="starts"
            type="time"
            className="input"
            required
            defaultValue={init?.starts ?? "08:00"}
          />
        </div>
        <div className="field">
          <label htmlFor={id("ends")}>پایان</label>
          <input
            id={id("ends")}
            name="ends"
            type="time"
            className="input"
            required
            defaultValue={init?.ends ?? "15:00"}
          />
        </div>
        <div className="field">
          <label htmlFor={id("breakMin")}>استراحت (دقیقه)</label>
          <input
            id={id("breakMin")}
            name="breakMin"
            type="number"
            min={0}
            max={600}
            className="input"
            defaultValue={init?.breakMin ?? 30}
          />
        </div>
      </div>
      <label className="check">
        <input type="checkbox" name="nextDay" defaultChecked={init?.nextDay} /> پایان در روز بعد (عبور از
        نیمه‌شب)
      </label>
      <fieldset>
        <legend>تعداد نیرو برای هر مهارت</legend>
        {needs.map((n, i) => (
          <div key={i} className="row">
            <select
              aria-label="مهارت"
              className="input"
              value={n.skill}
              onChange={(e) => setNeeds(needs.map((x, j) => (j === i ? { ...x, skill: e.target.value } : x)))}
            >
              {skills.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
            <input
              aria-label="تعداد"
              type="number"
              min={1}
              max={50}
              className="input"
              style={{ width: 90 }}
              value={n.qty}
              onChange={(e) =>
                setNeeds(needs.map((x, j) => (j === i ? { ...x, qty: Number(e.target.value) } : x)))
              }
            />
            {needs.length > 1 && (
              <button
                type="button"
                className="btn link"
                aria-label="حذف ردیف"
                onClick={() => setNeeds(needs.filter((_, j) => j !== i))}
              >
                ✕
              </button>
            )}
          </div>
        ))}
        <button
          type="button"
          className="btn link"
          onClick={() =>
            setNeeds([
              ...needs,
              {
                skill: skills.find((s) => !needs.some((n) => n.skill === s.id))?.id ?? skills[0]?.id ?? "",
                qty: 1,
              },
            ])
          }
        >
          ＋ مهارت دیگر
        </button>
        <input type="hidden" name="needs" value={JSON.stringify(needs)} />
      </fieldset>
    </>
  );
}

export function readPattern(f: FormData) {
  return {
    label: String(f.get("label")),
    starts: String(f.get("starts")),
    ends: String(f.get("ends")),
    nextDay: f.get("nextDay") === "on",
    breakMin: Number(f.get("breakMin") ?? 0),
    needs: JSON.parse(String(f.get("needs"))) as Need[],
  };
}
