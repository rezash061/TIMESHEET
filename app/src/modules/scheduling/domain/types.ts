/** Normalized solver input: one branch, one roster week, integer minutes relative to the UTC instant of the local week start. */
export type Span = [number, number];
export type Person = {
  id: string;
  skills: string[];
  open: Span[];
  leave: Span[];
  busy: Span[];
  used: number;
  max: number;
  target: number;
  rest: number;
  history: number;
  last: number;
};
export type Slot = {
  id: string;
  skill: string;
  a: number;
  b: number;
  pause: number;
  hard: boolean;
  old?: string;
  lock?: string;
  cost?: Record<string, number>;
};
export type Plan = Record<string, string | null>;
export type Score = [number, number, number, number, number, number];
export type SolveStatus = "optimal" | "feasible" | "unknown" | "infeasible";
export type SolveResult = {
  plan?: Plan;
  score?: Score;
  status: SolveStatus;
  nodes: number;
  engine: "reference" | "highs";
  ms: number;
  stages?: { name: string; status: string; value: number | null; ms: number }[];
};

export type Reason = "skill" | "availability" | "leave" | "busy/rest" | "cap" | "lock";

export const REASON_FA: Record<Reason, string> = {
  skill: "مهارت لازم را ندارد",
  availability: "در این بازه امکان حضور ثبت نکرده است",
  leave: "مرخصی تأییدشده دارد",
  "busy/rest": "شیفت دیگر یا حداقل فاصلهٔ استراحت",
  cap: "از سقف ساعت هفتگی بیشتر می‌شود",
  lock: "جایگاه برای فرد دیگری قفل است",
};

export const SCORE_LABELS_FA = ["کمبود", "تغییر", "فاصله از هدف (دقیقه)", "چرخش نوبت سخت", "ترجیح", "قدمت"];
