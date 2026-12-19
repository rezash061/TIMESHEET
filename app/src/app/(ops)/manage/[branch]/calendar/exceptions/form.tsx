"use client";

import { useState } from "react";
import { Dialog, ApiForm, Act } from "@/ui/client/kit";
import { PatternFields, readPattern } from "@/ui/client/pattern-fields";

const HELP: Record<string, string> = {
  closed: "همهٔ شیفت‌های الگو در این روز حذف می‌شوند. برنامهٔ منتشرشده تا ساخت دوباره تغییر نمی‌کند.",
  reopen: "تعطیلی ثبت‌شدهٔ همین روز بی‌اثر می‌شود و شیفت‌های الگو برمی‌گردند.",
  extra: "یک شیفت اضافه کنار شیفت‌های الگو ساخته می‌شود. برای روز تعطیل ابتدا بازگشایی لازم است.",
  replace: "شیفت‌های الگوی این روز با این نوبت جایگزین می‌شوند.",
};

export function ExceptionForm({
  branch,
  skills,
  today,
}: {
  branch: string;
  skills: { id: string; name: string }[];
  today: string;
}) {
  const [open, setOpen] = useState(false);
  const [kind, setKind] = useState("closed");
  return (
    <>
      <button type="button" className="btn primary" onClick={() => setOpen(true)}>
        ＋ ثبت استثنا
      </button>
      <Dialog open={open} onClose={() => setOpen(false)} title="ثبت استثنا" drawer>
        <ApiForm
          path={`/api/v1/branches/${branch}/exceptions`}
          opts={{ idem: true }}
          submit="ثبت استثنا"
          done="استثنا ثبت شد"
          build={(f) => {
            const base = { kind, day: f.get("day"), note: String(f.get("note") ?? "") || undefined };
            if (kind === "extra") return { ...base, pattern: readPattern(f) };
            if (kind === "replace") return { ...base, patterns: [readPattern(f)] };
            return base;
          }}
          then={() => {
            setOpen(false);
            location.reload();
          }}
        >
          <div className="field">
            <label htmlFor="ex-kind">نوع</label>
            <select id="ex-kind" className="input" value={kind} onChange={(e) => setKind(e.target.value)}>
              <option value="closed">تعطیلی</option>
              <option value="reopen">بازگشایی</option>
              <option value="extra">شیفت اضافه</option>
              <option value="replace">جایگزینی روز</option>
            </select>
          </div>
          <div className="field">
            <label htmlFor="ex-day">تاریخ</label>
            <input id="ex-day" name="day" type="date" className="input" required defaultValue={today} />
          </div>
          <p className="box gray">پیش‌نمایش اثر: {HELP[kind]}</p>
          {(kind === "extra" || kind === "replace") && (
            <PatternFields
              skills={skills}
              prefix="ex-"
              init={{
                label: kind === "extra" ? "اضافه" : "نوبت ویژه",
                starts: "18:00",
                ends: "21:00",
                nextDay: false,
                breakMin: 0,
                needs: [],
              }}
            />
          )}
          <div className="field">
            <label htmlFor="ex-note">یادداشت</label>
            <input id="ex-note" name="note" className="input" maxLength={200} />
          </div>
        </ApiForm>
      </Dialog>
    </>
  );
}

export function DeleteException({ branch, id }: { branch: string; id: string }) {
  return (
    <Act
      method="DELETE"
      path={`/api/v1/branches/${branch}/exceptions/${id}`}
      opts={{ idem: true }}
      className="btn link"
      confirm="این استثنا حذف شود؟"
      done="استثنا حذف شد"
      ariaLabel="حذف استثنا"
    >
      ✕
    </Act>
  );
}
