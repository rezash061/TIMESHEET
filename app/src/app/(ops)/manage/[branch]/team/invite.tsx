"use client";

import { useState } from "react";
import { ApiForm, Act } from "@/ui/client/kit";
import { shareOrCopy } from "@/ui/client/device";

export function InviteForm({ branch, skills }: { branch: string; skills: { id: string; name: string }[] }) {
  const [link, setLink] = useState<string | null>(null);
  return (
    <>
      <ApiForm
        path={`/api/v1/branches/${branch}/invites`}
        opts={{ idem: true }}
        submit="ساخت دعوت‌نامه"
        build={(f) => ({ email: f.get("email"), role: f.get("role"), skills: f.getAll("skills") })}
        then={(r) => setLink(location.origin + (r as { link: string }).link)}
        done="دعوت‌نامه ساخته شد"
      >
        <div className="field">
          <label htmlFor="inv-email">ایمیل</label>
          <input
            id="inv-email"
            name="email"
            type="email"
            className="input"
            dir="ltr"
            required
            autoComplete="off"
          />
        </div>
        <div className="field">
          <label htmlFor="inv-role">نقش</label>
          <select id="inv-role" name="role" className="input" defaultValue="employee">
            <option value="employee">کارمند</option>
            <option value="manager">مدیر</option>
          </select>
        </div>
        <fieldset>
          <legend>مهارت‌ها</legend>
          <div className="row wrap">
            {skills.map((s) => (
              <label key={s.id} className="check">
                <input type="checkbox" name="skills" value={s.id} /> {s.name}
              </label>
            ))}
          </div>
        </fieldset>
      </ApiForm>
      {link && (
        <div className="box green stack-s" role="status">
          <b>پیوند دعوت فقط همین یک بار نمایش داده می‌شود.</b>
          <input
            className="input"
            dir="ltr"
            readOnly
            value={link}
            aria-label="پیوند دعوت"
            onFocus={(e) => e.target.select()}
          />
          <button className="btn outline" type="button" onClick={() => shareOrCopy("دعوت به سرو", link)}>
            اشتراک یا کپی پیوند
          </button>
        </div>
      )}
    </>
  );
}

export function RevokeInvite({ branch, id }: { branch: string; id: string }) {
  return (
    <Act
      method="DELETE"
      path={`/api/v1/branches/${branch}/invites/${id}`}
      className="btn link"
      opts={{ idem: true }}
      confirm="این دعوت‌نامه باطل شود؟"
      done="دعوت باطل شد"
    >
      ابطال
    </Act>
  );
}
