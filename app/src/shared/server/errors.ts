export type ErrorCode =
  | "BAD_REQUEST"
  | "UNAUTHENTICATED"
  | "FORBIDDEN"
  | "NOT_FOUND"
  | "CONFLICT"
  | "STALE_REVISION"
  | "STALE_INPUT"
  | "LOCK_CONFLICT"
  | "GAP_CONFIRMATION_REQUIRED"
  | "PRICE_CHANGED"
  | "PAYMENT_UNKNOWN"
  | "IDEMPOTENCY_MISMATCH"
  | "DOMAIN_RULE"
  | "RATE_LIMITED"
  | "STEP_UP_REQUIRED"
  | "INTEGRATION_NOT_CONFIGURED"
  | "UNAVAILABLE";

const statusOf: Record<ErrorCode, number> = {
  BAD_REQUEST: 400,
  UNAUTHENTICATED: 401,
  FORBIDDEN: 403,
  NOT_FOUND: 404,
  CONFLICT: 409,
  STALE_REVISION: 412,
  STALE_INPUT: 409,
  LOCK_CONFLICT: 422,
  GAP_CONFIRMATION_REQUIRED: 422,
  PRICE_CHANGED: 409,
  PAYMENT_UNKNOWN: 409,
  IDEMPOTENCY_MISMATCH: 409,
  DOMAIN_RULE: 422,
  RATE_LIMITED: 429,
  STEP_UP_REQUIRED: 403,
  INTEGRATION_NOT_CONFIGURED: 503,
  UNAVAILABLE: 503,
};

export class AppError extends Error {
  readonly status: number;
  constructor(
    readonly code: ErrorCode,
    message: string,
    readonly detail?: unknown,
  ) {
    super(message);
    this.status = statusOf[code];
  }
}

export const notFound = (what = "مورد") => new AppError("NOT_FOUND", `${what} پیدا نشد`);
export const forbidden = (msg = "اجازهٔ این کار را ندارید") => new AppError("FORBIDDEN", msg);
export const domain = (msg: string, detail?: unknown) => new AppError("DOMAIN_RULE", msg, detail);
export const conflict = (msg: string, detail?: unknown) => new AppError("CONFLICT", msg, detail);

/** Map PostgreSQL errors that encode domain conflicts to safe API errors. */
export function fromPg(e: unknown): AppError | undefined {
  const err = e as { code?: string; constraint?: string };
  if (!err || typeof err.code !== "string") return undefined;
  switch (err.code) {
    case "23P01": // exclusion violation
      return new AppError("CONFLICT", "تداخل زمانی با رکورد دیگر", { constraint: err.constraint });
    case "23505":
      return new AppError("CONFLICT", "رکورد تکراری است", { constraint: err.constraint });
    case "23503":
      return new AppError("NOT_FOUND", "ارجاع نامعتبر است");
    case "23514":
      return new AppError("DOMAIN_RULE", "مقدار با قواعد سازگار نیست", { constraint: err.constraint });
    case "40001":
    case "40P01":
      return new AppError("CONFLICT", "تغییر هم‌زمان؛ دوباره تلاش کنید");
    case "22P02":
    case "22007":
    case "22008":
      return new AppError("BAD_REQUEST", "قالب مقدار نامعتبر است");
    default:
      return undefined;
  }
}
