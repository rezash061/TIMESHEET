import { faDay, faHm, WEEKDAYS } from "@/ui/format";

export type Rule = {
  id: string;
  weekday: number | null;
  day: string | null;
  start: number;
  end: number;
  kind: string;
  stale?: boolean;
};
export type Period = {
  id: string;
  from: string;
  until: string;
  defaultOpen: boolean;
  confirmed: boolean;
  label: string;
  rev: number;
  expired: boolean;
  rules: Rule[];
};

export const KIND_FA: Record<string, [string, string]> = {
  allow: ["آزاد", "green"],
  deny: ["ناممکن", "rose"],
  prefer: ["ترجیح", "blue"],
  avoid: ["ترجیح نمی‌دهم", "orange"],
};

export function RuleList({ rules }: { rules: Rule[] }) {
  if (!rules.length) return <p className="sub">بدون قاعدهٔ جزئی.</p>;
  return (
    <ul className="plain">
      {rules.map((r) => (
        <li key={r.id} className="between task">
          <span>
            {r.day ? faDay(r.day, { weekday: true }) : WEEKDAYS[r.weekday ?? 0]}{" "}
            {r.start === 0 && r.end >= 1440 ? "تمام روز" : `${faHm(r.start)} تا ${faHm(r.end)}`}
            {r.stale && <span className="badge orange">الگو تغییر کرده</span>}
          </span>
          <span className={`badge ${KIND_FA[r.kind][1]}`}>{KIND_FA[r.kind][0]}</span>
        </li>
      ))}
    </ul>
  );
}

export function PeriodSummary({ p }: { p: Period }) {
  return (
    <div className="stack-s">
      <div className="between">
        <b>
          {faDay(p.from)} تا {faDay(p.until, { year: true })} {p.label && `· ${p.label}`}
        </b>
        <span className={`badge ${p.expired ? "gray" : p.confirmed ? "green" : "orange"}`}>
          {p.expired ? "منقضی" : p.confirmed ? "تأییدشده" : "پیش‌نویس"}
        </span>
      </div>
      <small className="sub">
        پیش‌فرض: {p.defaultOpen ? "همهٔ زمان‌ها آزاد مگر قاعدهٔ مخالف" : "همهٔ زمان‌ها بسته مگر قاعدهٔ آزاد"}
      </small>
    </div>
  );
}
