"use client";

export class ApiError extends Error {
  constructor(
    public status: number,
    public code: string,
    message: string,
    public detail?: unknown,
    public traceId?: string,
  ) {
    super(message);
  }
}

function csrf() {
  const m = /(?:^|;\s*)sarv_csrf=([^;]+)/.exec(document.cookie);
  return m ? decodeURIComponent(m[1]) : "";
}

export type CallOpts = {
  idem?: boolean | string;
  rev?: number;
  signal?: AbortSignal;
  headers?: Record<string, string>;
};

/** Same-origin JSON call with CSRF header, optional Idempotency-Key and If-Match. */
export async function call<T = unknown>(
  method: string,
  path: string,
  body?: unknown,
  opts: CallOpts = {},
): Promise<T> {
  const headers: Record<string, string> = { accept: "application/json", ...opts.headers };
  if (method !== "GET") headers["x-csrf-token"] = csrf();
  if (body !== undefined) headers["content-type"] = "application/json";
  if (opts.idem) headers["idempotency-key"] = typeof opts.idem === "string" ? opts.idem : crypto.randomUUID();
  if (opts.rev !== undefined) headers["if-match"] = `"${opts.rev}"`;
  let res: Response;
  try {
    res = await fetch(path, {
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
      credentials: "same-origin",
      cache: "no-store",
      signal: opts.signal,
    });
  } catch (e) {
    if ((e as Error).name === "AbortError") throw e;
    throw new ApiError(0, "OFFLINE", "اتصال برقرار نشد. اینترنت را بررسی کنید و دوباره تلاش کنید.");
  }
  if (res.status === 204) return undefined as T;
  const json = await res.json().catch(() => null);
  if (!res.ok) {
    const e = json?.error ?? {};
    throw new ApiError(res.status, e.code ?? "ERROR", e.message ?? "خطای غیرمنتظره", e.detail, e.traceId);
  }
  return json as T;
}

export const errorText = (e: unknown) =>
  e instanceof ApiError
    ? e.message + (e.traceId && e.status >= 500 ? ` (کد پیگیری: ${e.traceId.slice(0, 8)})` : "")
    : "خطای غیرمنتظره رخ داد";

export function toast(text: string, tone: "ok" | "err" = "ok") {
  window.dispatchEvent(new CustomEvent("sarv:toast", { detail: { text, tone } }));
}
