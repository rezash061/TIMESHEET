"use client";

import { useState } from "react";
import { call } from "./api";
import { Icon } from "../icons";

export function LogoutButton({ className = "btn link" }: { className?: string }) {
  const [busy, setBusy] = useState(false);
  return (
    <button
      className={className}
      disabled={busy}
      onClick={async () => {
        setBusy(true);
        try {
          await call("POST", "/api/auth/logout");
        } finally {
          // drop any cached private navigations held by the service worker
          navigator.serviceWorker?.controller?.postMessage({ type: "LOGOUT" });
          location.assign("/login");
        }
      }}
    >
      <Icon name="out" />
      خروج
    </button>
  );
}
