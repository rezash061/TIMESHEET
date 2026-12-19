"use client";

import { ApiForm } from "@/ui/client/kit";

export function SkillForm({ branch }: { branch: string }) {
  return (
    <ApiForm
      path={`/api/v1/branches/${branch}/skills`}
      opts={{ idem: true }}
      submit="افزودن مهارت"
      done="مهارت افزوده شد"
      className="row wrap"
      build={(f) => ({ name: String(f.get("name")).trim() })}
    >
      <div className="field grow">
        <label htmlFor="skill-name">نام مهارت</label>
        <input
          id="skill-name"
          name="name"
          className="input"
          required
          maxLength={40}
          placeholder="مثلاً باریستا"
        />
      </div>
    </ApiForm>
  );
}
