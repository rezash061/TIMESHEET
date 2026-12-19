"use client";

import { useEffect, useState } from "react";

/**
 * Wall-clock time that only exists after hydration. Rendering Date.now() during SSR makes the server's clock
 * and time zone leak into markup and causes hydration mismatches; this returns null on the server and on the
 * first client render, then ticks every `everyMs`.
 */
export function useNow(everyMs = 0, offsetMs = 0): number | null {
  const [now, setNow] = useState<number | null>(null);
  useEffect(() => {
    setNow(Date.now() + offsetMs);
    if (!everyMs) return;
    const t = setInterval(() => setNow(Date.now() + offsetMs), everyMs);
    return () => clearInterval(t);
  }, [everyMs, offsetMs]);
  return now;
}

export function useMounted() {
  const [m, setM] = useState(false);
  useEffect(() => setM(true), []);
  return m;
}
