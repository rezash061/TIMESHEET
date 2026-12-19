"use client";

import { ApiForm } from "@/ui/client/kit";
import { isoToZoned, zonedToIso } from "@/ui/client/zone";

export function CorrectionForm({
  branch,
  zone,
  id,
  started,
  ended,
}: {
  branch: string;
  zone: string;
  id: string;
  started: string;
  ended: string | null;
}) {
  const s = isoToZoned(started, zone);
  const e = ended ? isoToZoned(ended, zone) : s;
  return (
    <ApiForm
      path={`/api/v1/branches/${branch}/attendance/${id}/corrections`}
      opts={{ idem: true }}
      submit="ارسال برای مدیر"
      done="درخواست اصلاح ارسال شد"
      then={() => location.reload()}
      build={(f) => ({
        started: zonedToIso(String(f.get("sd")), String(f.get("st")), zone),
        ended: zonedToIso(String(f.get("ed")), String(f.get("et")), zone),
        reason: String(f.get("reason")),
      })}
    >
      <div className="grid2">
        <div className="field">
          <label htmlFor="sd">تاریخ ورود</label>
          <input id="sd" name="sd" type="date" className="input" defaultValue={s.date} required />
        </div>
        <div className="field">
          <label htmlFor="st">ساعت ورود</label>
          <input id="st" name="st" type="time" className="input" defaultValue={s.time} required />
        </div>
        <div className="field">
          <label htmlFor="ed">تاریخ خروج</label>
          <input id="ed" name="ed" type="date" className="input" defaultValue={e.date} required />
        </div>
        <div className="field">
          <label htmlFor="et">ساعت خروج</label>
          <input id="et" name="et" type="time" className="input" defaultValue={e.time} required />
        </div>
      </div>
      <div className="field">
        <label htmlFor="reason">توضیح</label>
        <textarea
          id="reason"
          name="reason"
          className="input"
          required
          minLength={3}
          maxLength={300}
          placeholder="مثلاً خروج را فراموش کردم"
        />
      </div>
    </ApiForm>
  );
}
