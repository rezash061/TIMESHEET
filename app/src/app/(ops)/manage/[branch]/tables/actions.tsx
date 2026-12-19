"use client";

import { useState } from "react";
import { ApiForm, Act, Dialog } from "@/ui/client/kit";
import { QrScanner } from "@/ui/client/scanner";

export function NewTable({ branch }: { branch: string }) {
  return (
    <ApiForm
      path={`/api/v1/branches/${branch}/tables`}
      opts={{ idem: true }}
      submit="افزودن میز"
      done="میز افزوده شد"
      className="row"
      build={(f) => ({ label: String(f.get("label")).trim() })}
    >
      <input
        name="label"
        className="input"
        aria-label="نام یا شمارهٔ میز"
        placeholder="شمارهٔ میز"
        required
        maxLength={20}
        style={{ width: 120 }}
      />
    </ApiForm>
  );
}

export function RotateTable({ branch, id, rev }: { branch: string; id: string; rev: number }) {
  return (
    <Act
      path={`/api/v1/branches/${branch}/tables/${id}/rotate`}
      opts={{ idem: true, rev }}
      className="btn link"
      confirm="QR تازه ساخته شود؟ کد چاپ‌شدهٔ فعلی برای سفارش تازه کار نمی‌کند و باید دوباره چاپ شود."
      done="QR تازه ساخته شد"
    >
      QR تازه
    </Act>
  );
}

export function PrintButton() {
  return (
    <button className="btn outline" onClick={() => window.print()}>
      چاپ QRها
    </button>
  );
}

export function ScanTest() {
  const [open, setOpen] = useState(false);
  const [res, setRes] = useState<string | null>(null);
  let ok = false;
  try {
    ok =
      !!res &&
      new URL(res).origin === location.origin &&
      /^\/m\/[a-z0-9-]+\/t\/[A-Za-z0-9_-]+$/.test(new URL(res).pathname);
  } catch {
    ok = false;
  }
  return (
    <>
      <button className="btn outline" onClick={() => (setRes(null), setOpen(true))}>
        آزمون اسکن
      </button>
      <Dialog open={open} onClose={() => setOpen(false)} title="آزمون اسکن QR">
        {res ? (
          <div className="stack-s">
            <p className={`banner ${ok ? "ok" : "err"}`}>
              {ok ? "این QR به منوی همین شعبه اشاره می‌کند." : "این QR متعلق به این برنامه نیست."}
            </p>
            <bdi dir="ltr" style={{ wordBreak: "break-all" }}>
              {res}
            </bdi>
            {ok && (
              <a className="btn primary" href={res}>
                باز کردن
              </a>
            )}
            <button className="btn outline" onClick={() => setRes(null)}>
              اسکن دوباره
            </button>
          </div>
        ) : (
          open && <QrScanner onResult={setRes} onClose={() => setOpen(false)} />
        )}
      </Dialog>
    </>
  );
}
