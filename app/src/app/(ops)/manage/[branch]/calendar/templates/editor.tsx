"use client";

import { useState } from "react";
import { Dialog, ApiForm, Act } from "@/ui/client/kit";
import { PatternFields, readPattern } from "@/ui/client/pattern-fields";
import { toast } from "@/ui/client/api";
import { WEEKDAYS } from "@/shared/time/persian";

type T = {
  id: string;
  weekday: number;
  validFrom: string;
  validUntil: string | null;
  label: string;
  starts: string;
  ends: string;
  nextDay: boolean;
  breakMin: number;
  rev: number;
  needs: { skill: string; qty: number }[];
};

export function TemplateEditor({
  branch,
  skills,
  today,
  edit,
}: {
  branch: string;
  skills: { id: string; name: string }[];
  today: string;
  edit?: T;
}) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" className={edit ? "btn link" : "btn primary"} onClick={() => setOpen(true)}>
        {edit ? "ویرایش" : "＋ الگوی تازه"}
      </button>
      <Dialog open={open} onClose={() => setOpen(false)} title={edit ? "ویرایش الگو" : "الگوی تازه"} drawer>
        <ApiForm
          method={edit ? "PUT" : "POST"}
          path={`/api/v1/branches/${branch}/templates${edit ? `/${edit.id}` : ""}`}
          opts={{ idem: true, rev: edit?.rev }}
          submit="ذخیرهٔ الگو"
          build={(f) => ({
            weekday: Number(f.get("weekday")),
            validFrom: f.get("validFrom"),
            validUntil: f.get("validUntil") || null,
            ...readPattern(f),
          })}
          then={(r) => {
            const a = (r as { affected?: unknown[] }).affected;
            toast(
              a?.length
                ? `الگو ذخیره شد؛ ${a.length} شیفت آینده از نسخهٔ قبلی ساخته شده و برای اعمال باید دوباره چیدمان شود`
                : "الگو ذخیره شد",
            );
            setOpen(false);
            location.reload();
          }}
        >
          <div className="field">
            <label htmlFor="weekday">روز هفته</label>
            <select id="weekday" name="weekday" className="input" defaultValue={edit?.weekday ?? 0}>
              {WEEKDAYS.map((d, i) => (
                <option key={d} value={i}>
                  {d}
                </option>
              ))}
            </select>
          </div>
          <div className="grid2">
            <div className="field">
              <label htmlFor="validFrom">اعتبار از</label>
              <input
                id="validFrom"
                name="validFrom"
                type="date"
                className="input"
                required
                defaultValue={edit?.validFrom ?? today}
              />
            </div>
            <div className="field">
              <label htmlFor="validUntil">تا (اختیاری)</label>
              <input
                id="validUntil"
                name="validUntil"
                type="date"
                className="input"
                defaultValue={edit?.validUntil ?? ""}
              />
            </div>
          </div>
          <PatternFields skills={skills} init={edit} />
        </ApiForm>
      </Dialog>
    </>
  );
}

export function ArchiveTemplate({ branch, id }: { branch: string; id: string }) {
  return (
    <Act
      method="DELETE"
      path={`/api/v1/branches/${branch}/templates/${id}`}
      opts={{ idem: true }}
      className="btn link"
      confirm="این الگو بایگانی شود؟ برنامه‌های منتشرشده تغییر نمی‌کنند."
      done="الگو بایگانی شد"
    >
      بایگانی
    </Act>
  );
}
