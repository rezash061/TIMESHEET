"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { useNow } from "./use-now";
import { faDigits } from "@/shared/time/persian";
import { call, errorText, toast, ApiError } from "./api";
import { stepUp } from "./stepup";

type State = {
  open: {
    id: string;
    started: string;
    breaks: { started: string; ended: string | null }[];
    flags: string[];
  } | null;
  allowed: string[];
  serverTime: string;
};

const LABEL: Record<string, string> = {
  in: "ثبت ورود",
  breakStart: "شروع استراحت",
  breakEnd: "پایان استراحت",
  out: "ثبت خروج",
};

export function ClockPanel({
  branch,
  initial,
  stepUpRequired,
  sandbox,
  big,
  zone = "Asia/Tehran",
}: {
  zone?: string;
  branch: string;
  initial: State;
  stepUpRequired: boolean;
  sandbox: boolean;
  big?: boolean;
}) {
  const router = useRouter();
  const [st, setSt] = useState(initial);
  const [busy, setBusy] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  // server time is authoritative: measure the device clock offset once, after hydration
  const [skew, setSkew] = useState(0);
  useEffect(() => setSkew(new Date(initial.serverTime).getTime() - Date.now()), [initial.serverTime]);
  const tick = useNow(1000, skew);
  const now = tick ?? new Date(initial.serverTime).getTime();
  useEffect(() => setSt(initial), [initial]);
  const fmt = (ms: number) =>
    new Intl.DateTimeFormat("fa-IR", {
      timeZone: zone,
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
      hourCycle: "h23",
    }).format(new Date(ms));
  const onBreak = st.open?.breaks.some((b) => !b.ended);
  const workedMs = st.open
    ? now -
      new Date(st.open.started).getTime() -
      st.open.breaks.reduce(
        (n, b) => n + ((b.ended ? new Date(b.ended).getTime() : now) - new Date(b.started).getTime()),
        0,
      )
    : 0;
  async function act(action: string) {
    setBusy(action);
    setErr(null);
    const requestId = crypto.randomUUID();
    try {
      const headers: Record<string, string> = {};
      if (stepUpRequired) headers["x-step-up"] = await stepUp(branch, `clock.${action}`, requestId, sandbox);
      await call(
        "POST",
        `/api/v1/branches/${branch}/clock`,
        { action, requestId },
        { idem: requestId, headers },
      );
      const next = await call<State>("GET", `/api/v1/branches/${branch}/clock`);
      setSt(next);
      toast(`${LABEL[action]} در ${fmt(Date.parse(next.serverTime))} ثبت شد`);
      router.refresh();
    } catch (e) {
      setErr(
        e instanceof ApiError && e.code === "OFFLINE"
          ? "اتصال برقرار نیست. ثبت زمان فقط با اتصال و زمان سرور انجام می‌شود؛ دوباره تلاش کنید."
          : errorText(e),
      );
    } finally {
      setBusy(null);
    }
  }
  return (
    <section className="card pad stack" aria-labelledby="clk">
      <h2 id="clk">ثبت زمان</h2>
      <div className="clockface" aria-live="off">
        {tick === null ? "\u00a0" : fmt(now)}
      </div>
      <p className="sub" style={{ textAlign: "center" }}>
        زمان سرور ملاک است؛ ساعت دستگاه شما اثری ندارد.
      </p>
      {st.open ? (
        <p className={`banner ${onBreak ? "warn" : "ok"}`} aria-live="polite">
          {onBreak ? "در استراحت" : "در شیفت"} از {fmt(new Date(st.open.started).getTime())} · کار خالص{" "}
          {faDigits(
            `${Math.floor(workedMs / 3600000)}:${String(Math.floor((workedMs % 3600000) / 60000)).padStart(2, "0")}`,
          )}
          {st.open.flags.includes("no_shift") && " · خارج از برنامه"}
          {st.open.flags.includes("missing_out") && " · خروج فراموش‌شده؛ اصلاح بخواهید"}
        </p>
      ) : (
        <p className="sub" style={{ textAlign: "center" }}>
          ورود باز ندارید.
        </p>
      )}
      {err && (
        <p className="banner err" role="alert">
          {err}
        </p>
      )}
      <div className={big ? "stack-s" : "row wrap"}>
        {st.allowed.map((a) => (
          <button
            key={a}
            className={`btn ${a === "in" || a === "out" ? "primary" : "outline"} big ${big ? "block" : ""}`}
            disabled={!!busy}
            onClick={() => act(a)}
          >
            {busy === a && <span className="spin" aria-hidden="true" />}
            {LABEL[a]}
          </button>
        ))}
      </div>
      {stepUpRequired && <small className="sub">این شعبه برای ثبت زمان احراز دوباره می‌خواهد.</small>}
    </section>
  );
}
