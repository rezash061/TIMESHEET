"use client";

import { ApiForm } from "@/ui/client/kit";

const PERMS: [string, string][] = [
  ["orders.manage", "مدیریت صف سفارش"],
  ["prints.manage", "چاپ و بازچاپ"],
  ["catalog.availability", "تغییر موجودی منو"],
];

type M = {
  id: string;
  rev: number;
  role: string;
  active: boolean;
  targetMin: number;
  maxMin: number;
  restMin: number;
  permissions: string[];
  skills: string[];
};

export function MemberForm({
  branch,
  member,
  skills,
  self,
}: {
  branch: string;
  member: M;
  skills: { id: string; name: string }[];
  self: boolean;
}) {
  const h = (n: number) => String(Math.round((n / 60) * 10) / 10);
  return (
    <ApiForm
      method="PATCH"
      path={`/api/v1/branches/${branch}/team/${member.id}`}
      opts={{ idem: true, rev: member.rev }}
      submit="ذخیرهٔ تغییرات"
      done="پرونده ذخیره شد"
      build={(f) => {
        const target = Math.round(Number(f.get("target")) * 60),
          max = Math.round(Number(f.get("max")) * 60);
        if (target > max) throw new Error("ساعت هدف نباید از سقف هفتگی بیشتر باشد");
        return {
          skills: f.getAll("skills"),
          targetMin: target,
          maxMin: max,
          restMin: Math.round(Number(f.get("rest")) * 60),
          permissions: f.getAll("perm"),
          active: f.get("active") === "on",
        };
      }}
    >
      <fieldset>
        <legend>مهارت‌ها</legend>
        <div className="row wrap">
          {skills.map((s) => (
            <label key={s.id} className="check">
              <input
                type="checkbox"
                name="skills"
                value={s.id}
                defaultChecked={member.skills.includes(s.id)}
              />{" "}
              {s.name}
            </label>
          ))}
        </div>
      </fieldset>
      <div className="grid3">
        <div className="field">
          <label htmlFor="target">هدف هفتگی (ساعت)</label>
          <input
            id="target"
            name="target"
            type="number"
            min={0}
            max={168}
            step={0.5}
            className="input"
            defaultValue={h(member.targetMin)}
          />
        </div>
        <div className="field">
          <label htmlFor="max">سقف هفتگی (ساعت)</label>
          <input
            id="max"
            name="max"
            type="number"
            min={0}
            max={168}
            step={0.5}
            className="input"
            defaultValue={h(member.maxMin)}
          />
        </div>
        <div className="field">
          <label htmlFor="rest">حداقل استراحت (ساعت)</label>
          <input
            id="rest"
            name="rest"
            type="number"
            min={0}
            max={24}
            step={0.5}
            className="input"
            defaultValue={h(member.restMin)}
          />
        </div>
      </div>
      {member.role !== "manager" && (
        <fieldset>
          <legend>مجوزهای عملیات</legend>
          {PERMS.map(([k, t]) => (
            <label key={k} className="check">
              <input type="checkbox" name="perm" value={k} defaultChecked={member.permissions.includes(k)} />{" "}
              {t}
            </label>
          ))}
        </fieldset>
      )}
      <label className="check">
        <input type="checkbox" name="active" defaultChecked={member.active} disabled={self} /> عضویت فعال
      </label>
      {self && <input type="hidden" name="active" value="on" />}
      <small className="hint">
        غیرفعال‌سازی عضوی که شیفت آینده دارد، تا ثبت مرخصی یا جایگزینی رد می‌شود.
      </small>
    </ApiForm>
  );
}
