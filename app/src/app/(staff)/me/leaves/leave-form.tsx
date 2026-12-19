"use client";

import { ApiForm } from "@/ui/client/kit";
import { isoToZoned, zonedToIso } from "@/ui/client/zone";

export function LeaveForm({
  branch,
  zone,
  start,
  end,
}: {
  branch: string;
  zone: string;
  start?: string;
  end?: string;
}) {
  const s = start ? isoToZoned(start, zone) : null;
  const e = end ? isoToZoned(end, zone) : null;
  return (
    <ApiForm
      path={`/api/v1/branches/${branch}/leaves`}
      opts={{ idem: true }}
      submit="ارسال درخواست"
      done="درخواست مرخصی ارسال شد"
      build={(f) => {
        const a = zonedToIso(String(f.get("sd")), String(f.get("st")), zone);
        const b = zonedToIso(String(f.get("ed")), String(f.get("et")), zone);
        if (b <= a) throw new Error("پایان باید بعد از شروع باشد");
        return { start: a, end: b, reason: String(f.get("reason") ?? "") || undefined };
      }}
      then={() => location.assign("/me/leaves")}
    >
      <div className="grid2">
        <div className="field">
          <label htmlFor="sd">از تاریخ</label>
          <input id="sd" name="sd" type="date" className="input" required defaultValue={s?.date} />
        </div>
        <div className="field">
          <label htmlFor="st">ساعت</label>
          <input id="st" name="st" type="time" className="input" required defaultValue={s?.time ?? "00:00"} />
        </div>
        <div className="field">
          <label htmlFor="ed">تا تاریخ</label>
          <input id="ed" name="ed" type="date" className="input" required defaultValue={e?.date} />
        </div>
        <div className="field">
          <label htmlFor="et">ساعت</label>
          <input id="et" name="et" type="time" className="input" required defaultValue={e?.time ?? "23:59"} />
        </div>
      </div>
      <div className="field">
        <label htmlFor="reason">توضیح (فقط مدیر می‌بیند)</label>
        <textarea id="reason" name="reason" className="input" maxLength={500} />
      </div>
    </ApiForm>
  );
}
