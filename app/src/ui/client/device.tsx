"use client";

import { useEffect, useState } from "react";
import { call, errorText, toast } from "./api";

/** Registers the service worker and offers a reload when a new version is waiting. */
export function SwRegister() {
  const [waiting, setWaiting] = useState<ServiceWorker | null>(null);
  useEffect(() => {
    if (!("serviceWorker" in navigator) || process.env.NODE_ENV !== "production") return;
    navigator.serviceWorker
      .register("/sw.js", { scope: "/" })
      .then((reg) => {
        if (reg.waiting && navigator.serviceWorker.controller) setWaiting(reg.waiting);
        reg.addEventListener("updatefound", () => {
          const w = reg.installing;
          w?.addEventListener("statechange", () => {
            if (w.state === "installed" && navigator.serviceWorker.controller) setWaiting(w);
          });
        });
      })
      .catch(() => {});
    // Reload only when the person accepted an update. The first install also fires controllerchange
    // (clients.claim) and must not reload a page that may hold unsaved input.
    let reloaded = false;
    navigator.serviceWorker.addEventListener("controllerchange", () => {
      if (!reloaded && sessionStorage.getItem("sarv_sw_update") === "1") {
        reloaded = true;
        sessionStorage.removeItem("sarv_sw_update");
        location.reload();
      }
    });
  }, []);
  if (!waiting) return null;
  return (
    <div className="toast" role="status">
      نسخهٔ تازهٔ برنامه آماده است.{" "}
      <button
        className="btn link"
        style={{ color: "#fff" }}
        onClick={() => {
          sessionStorage.setItem("sarv_sw_update", "1");
          waiting.postMessage({ type: "SKIP_WAITING" });
        }}
      >
        به‌روزرسانی
      </button>
    </div>
  );
}

type BIPEvent = Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: string }> };

/** Install guidance: native prompt where supported, platform instructions elsewhere. */
export function InstallCard() {
  const [evt, setEvt] = useState<BIPEvent | null>(null);
  const [standalone, setStandalone] = useState(false);
  const [ios, setIos] = useState(false);
  useEffect(() => {
    setStandalone(
      window.matchMedia("(display-mode: standalone)").matches ||
        (navigator as { standalone?: boolean }).standalone === true,
    );
    setIos(/iphone|ipad|ipod/i.test(navigator.userAgent));
    const on = (e: Event) => {
      e.preventDefault();
      setEvt(e as BIPEvent);
    };
    window.addEventListener("beforeinstallprompt", on);
    return () => window.removeEventListener("beforeinstallprompt", on);
  }, []);
  if (standalone) return <p className="banner ok">برنامه روی این دستگاه نصب شده است.</p>;
  return (
    <div className="stack-s">
      {evt ? (
        <button
          className="btn primary"
          onClick={async () => {
            await evt.prompt();
            setEvt(null);
          }}
        >
          نصب برنامه روی این دستگاه
        </button>
      ) : ios ? (
        <p className="sub">در Safari دکمهٔ «اشتراک‌گذاری» را بزنید و «افزودن به صفحهٔ اصلی» را انتخاب کنید.</p>
      ) : (
        <p className="sub">از منوی مرورگر گزینهٔ «نصب برنامه» یا «افزودن به صفحهٔ اصلی» را انتخاب کنید.</p>
      )}
    </div>
  );
}

function b64ToBytes(s: string) {
  const pad = "=".repeat((4 - (s.length % 4)) % 4);
  const raw = atob((s + pad).replace(/-/g, "+").replace(/_/g, "/"));
  return Uint8Array.from(raw, (c) => c.charCodeAt(0));
}

/** Opt-in Web Push for this device; generic notification text only. */
export function PushToggle({ branch, vapid, existing }: { branch: string; vapid: string; existing: number }) {
  const [state, setState] = useState<"idle" | "busy" | "on" | "denied" | "unsupported">(
    existing ? "on" : "idle",
  );
  useEffect(() => {
    if (!("serviceWorker" in navigator) || !("PushManager" in window) || !vapid) setState("unsupported");
    else if (Notification.permission === "denied") setState("denied");
  }, [vapid]);
  if (state === "unsupported")
    return (
      <p className="sub">
        اعلان فوری در این مرورگر یا این نسخه فعال نیست. اعلان‌ها در صفحهٔ «اعلان‌ها» نمایش داده می‌شوند.
      </p>
    );
  if (state === "denied") return <p className="sub">اجازهٔ اعلان در تنظیمات مرورگر رد شده است.</p>;
  return (
    <button
      className="btn outline"
      disabled={state === "busy" || state === "on"}
      onClick={async () => {
        setState("busy");
        try {
          const perm = await Notification.requestPermission();
          if (perm !== "granted") return setState("denied");
          const reg = await navigator.serviceWorker.ready;
          const sub = await reg.pushManager.subscribe({
            userVisibleOnly: true,
            applicationServerKey: b64ToBytes(vapid),
          });
          const j = sub.toJSON();
          let deviceId = localStorage.getItem("sarv_device");
          if (!deviceId) localStorage.setItem("sarv_device", (deviceId = crypto.randomUUID()));
          await call(
            "POST",
            `/api/v1/branches/${branch}/me/push-subscriptions`,
            {
              deviceId,
              topics: ["schedule", "offers", "orders", "leave"],
              subscription: { endpoint: j.endpoint, keys: j.keys },
            },
            { idem: true },
          );
          setState("on");
          toast("اعلان این دستگاه فعال شد");
        } catch (e) {
          toast(errorText(e), "err");
          setState("idle");
        }
      }}
    >
      {state === "on" ? "اعلان فعال است" : "فعال‌سازی اعلان روی این دستگاه"}
    </button>
  );
}

/** Keeps the screen awake while a queue is open (where supported). */
export function WakeLock() {
  const [on, setOn] = useState<boolean | null>(null);
  useEffect(() => {
    const nav = navigator as Navigator & {
      wakeLock?: { request: (t: "screen") => Promise<{ release: () => Promise<void> }> };
    };
    if (!nav.wakeLock) return setOn(null);
    let lock: { release: () => Promise<void> } | undefined;
    const get = () =>
      nav
        .wakeLock!.request("screen")
        .then((l) => {
          lock = l;
          setOn(true);
        })
        .catch(() => setOn(false));
    get();
    const vis = () => document.visibilityState === "visible" && get();
    document.addEventListener("visibilitychange", vis);
    return () => {
      document.removeEventListener("visibilitychange", vis);
      lock?.release().catch(() => {});
    };
  }, []);
  if (on === null) return null;
  return (
    <span className={`badge ${on ? "green" : "gray"}`}>{on ? "صفحه روشن می‌ماند" : "قفل صفحه فعال است"}</span>
  );
}

export async function shareOrCopy(title: string, url: string) {
  if (navigator.share) {
    try {
      await navigator.share({ title, url });
      return;
    } catch {
      /* cancelled */
    }
  }
  await navigator.clipboard.writeText(url);
  toast("پیوند کپی شد");
}
