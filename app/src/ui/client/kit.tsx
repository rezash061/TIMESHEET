"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useTransition, type ReactNode } from "react";
import { call, errorText, toast, type CallOpts } from "./api";

export function Toaster() {
  const [msg, setMsg] = useState<{ text: string; tone: string } | null>(null);
  useEffect(() => {
    let t: ReturnType<typeof setTimeout>;
    const on = (e: Event) => {
      setMsg((e as CustomEvent).detail);
      clearTimeout(t);
      t = setTimeout(() => setMsg(null), 4000);
    };
    window.addEventListener("sarv:toast", on);
    return () => window.removeEventListener("sarv:toast", on);
  }, []);
  return (
    <div
      role="status"
      aria-live="polite"
      className={`toast ${msg ? "" : "sr-only"} ${msg?.tone === "err" ? "err" : ""}`}
    >
      {msg?.text}
    </div>
  );
}

/** Button that performs one API call, shows a spinner while its own request runs, then refreshes server data. */
export function Act({
  method = "POST",
  path,
  body,
  opts,
  children,
  className = "btn outline",
  confirm,
  done,
  then,
  disabled,
  ariaLabel,
}: {
  method?: string;
  path: string;
  body?: unknown;
  opts?: CallOpts;
  children: ReactNode;
  className?: string;
  confirm?: string;
  done?: string;
  then?: (r: unknown) => void;
  disabled?: boolean;
  ariaLabel?: string;
}) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [, start] = useTransition();
  const [ask, setAsk] = useState(false);
  async function run() {
    setBusy(true);
    try {
      const r = await call(method, path, body, opts);
      if (done) toast(done);
      if (then) then(r);
      else start(() => router.refresh());
    } catch (e) {
      toast(errorText(e), "err");
    } finally {
      setBusy(false);
      setAsk(false);
    }
  }
  return (
    <>
      <button
        type="button"
        className={className}
        disabled={disabled || busy}
        aria-busy={busy}
        aria-label={ariaLabel}
        onClick={() => (confirm ? setAsk(true) : run())}
      >
        {busy && <span className="spin" aria-hidden="true" />}
        {children}
      </button>
      {confirm && (
        <Dialog open={ask} onClose={() => setAsk(false)} title="تأیید">
          <p>{confirm}</p>
          <div className="actions">
            <button type="button" className="btn primary" onClick={run} disabled={busy}>
              {busy && <span className="spin" aria-hidden="true" />}
              تأیید
            </button>
            <button type="button" className="btn outline" onClick={() => setAsk(false)}>
              انصراف
            </button>
          </div>
        </Dialog>
      )}
    </>
  );
}

export function Dialog({
  open,
  onClose,
  title,
  children,
  drawer,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  children: ReactNode;
  drawer?: boolean;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    if (!open && d.open) d.close();
  }, [open]);
  return (
    <dialog ref={ref} className={drawer ? "drawer" : "dlg"} onClose={onClose} aria-label={title}>
      {open && (
        <>
          <div className="between">
            <h2>{title}</h2>
            <button type="button" className="btn link" aria-label="بستن" onClick={onClose}>
              ✕
            </button>
          </div>
          <div className="stack mt">{children}</div>
        </>
      )}
    </dialog>
  );
}

/** Form wrapper: collects named fields, calls the API, shows field errors from detail.issues. */
export function ApiForm({
  method = "POST",
  path,
  build,
  opts,
  children,
  submit,
  done,
  then,
  className = "stack",
}: {
  method?: string;
  path: string;
  build: (f: FormData) => unknown;
  opts?: CallOpts;
  children: ReactNode;
  submit: string;
  done?: string;
  then?: (r: unknown) => void;
  className?: string;
}) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const idem = useRef<string | null>(null);
  return (
    <form
      className={className}
      noValidate={false}
      onSubmit={async (e) => {
        e.preventDefault();
        setErr(null);
        let body: unknown;
        try {
          body = build(new FormData(e.currentTarget));
        } catch (x) {
          setErr((x as Error).message);
          return;
        }
        setBusy(true);
        idem.current ??= crypto.randomUUID();
        try {
          const r = await call(method, path, body, { ...opts, idem: opts?.idem ? idem.current : undefined });
          idem.current = null;
          if (done) toast(done);
          if (then) then(r);
          else router.refresh();
        } catch (x) {
          idem.current = null;
          setErr(errorText(x));
        } finally {
          setBusy(false);
        }
      }}
    >
      {children}
      {err && (
        <p className="banner err" role="alert">
          {err}
        </p>
      )}
      <div className="actions">
        <button className="btn primary" disabled={busy} aria-busy={busy}>
          {busy && <span className="spin" aria-hidden="true" />}
          {submit}
        </button>
      </div>
    </form>
  );
}

export function Refresher({ ms, label = true }: { ms: number; label?: boolean }) {
  const router = useRouter();
  const [at, setAt] = useState<Date | null>(null);
  useEffect(() => {
    setAt(new Date());
    const t = setInterval(() => {
      if (document.visibilityState === "visible") {
        router.refresh();
        setAt(new Date());
      }
    }, ms);
    return () => clearInterval(t);
  }, [ms, router]);
  if (!label || !at) return null;
  return (
    <small className="sub" aria-live="off">
      آخرین دریافت{" "}
      {new Intl.DateTimeFormat("fa-IR", {
        hour: "2-digit",
        minute: "2-digit",
        second: "2-digit",
        hourCycle: "h23",
      }).format(at)}
    </small>
  );
}
