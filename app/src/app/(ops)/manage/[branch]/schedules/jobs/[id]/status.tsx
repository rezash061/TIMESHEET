"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { call, errorText } from "@/ui/client/api";
import { GenerateButton } from "../../actions";

type Job = {
  id: string;
  state: string;
  attempts: number;
  createdAt: string;
  runAt: string;
  result: { scheduleId?: string; status?: string } | null;
  error: string | null;
};

const FA: Record<string, string> = {
  queued: "در صف",
  running: "در حال محاسبه",
  done: "تمام شد",
  failed: "ناموفق",
  dead: "متوقف شد",
};

export function JobStatus({ branch, id, week }: { branch: string; id: string; week?: string }) {
  const [job, setJob] = useState<Job | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [since] = useState(() => Date.now());
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    let stop = false;
    const tick = async () => {
      try {
        const j = await call<Job>("GET", `/api/v1/branches/${branch}/jobs/${id}`);
        if (stop) return;
        setJob(j);
        setErr(null);
        if (j.state === "done" && j.result?.scheduleId) {
          location.assign(`/manage/${branch}/schedules/${j.result.scheduleId}`);
          return;
        }
        if (j.state === "failed" || j.state === "dead") return;
      } catch (e) {
        setErr(errorText(e));
      }
      setNow(Date.now());
      if (!stop) setTimeout(tick, 1500);
    };
    tick();
    return () => {
      stop = true;
    };
  }, [branch, id]);
  const secs = Math.round((now - since) / 1000);
  const stalled = job && (job.state === "queued" || job.state === "running") && secs > 90;
  return (
    <section className="card pad stack" aria-live="polite">
      <div className="row">
        {job && (job.state === "queued" || job.state === "running") && (
          <span className="spin" aria-hidden="true" />
        )}
        <b>{job ? (FA[job.state] ?? job.state) : "در حال دریافت وضعیت…"}</b>
        {job && (
          <span className="badge gray">تلاش {new Intl.NumberFormat("fa-IR").format(job.attempts)}</span>
        )}
      </div>
      <small className="sub">از شروع پیگیری: {new Intl.NumberFormat("fa-IR").format(secs)} ثانیه</small>
      {err && <p className="banner err">{err}</p>}
      {stalled && week && <GenerateButton branch={branch} week={week} label="اجرای دوباره" />}
      {stalled && (
        <p className="banner warn">
          محاسبه بیش از انتظار طول کشیده است. این به معنی کمبود قطعی نیست؛ اگر پردازشگر پس‌زمینه در حال اجرا
          نیست، آن را اجرا کنید یا دوباره تلاش کنید.
        </p>
      )}
      {job && (job.state === "failed" || job.state === "dead") && (
        <>
          <p className="banner err">
            {job.error ?? "محاسبه کامل نشد."} این نتیجه کمبود قطعی هفته را اعلام نمی‌کند.
          </p>
          {week && <GenerateButton branch={branch} week={week} label="اجرای دوباره" />}
        </>
      )}
      <Link className="btn link" href={`/manage/${branch}/schedules`}>
        بازگشت به آمادگی هفته
      </Link>
    </section>
  );
}
