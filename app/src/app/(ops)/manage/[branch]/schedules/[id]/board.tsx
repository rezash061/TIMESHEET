"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { call, errorText, toast, ApiError } from "@/ui/client/api";
import { Dialog } from "@/ui/client/kit";
import { Icon } from "@/ui/icons";
import { addDays } from "@/shared/time/zone";
import {
  faDay,
  faDayNumber,
  faDigits,
  faHours,
  WEEKDAYS,
  initials,
  toneFor,
  STATUS_FA,
  SCHEDULE_STATE_FA,
} from "@/ui/format";
import { SCORE_LABELS_FA } from "@/modules/scheduling/domain/types";
import { GenerateButton } from "../actions";

export type BoardSlot = {
  id: string;
  person: string | null;
  locked: boolean;
  ordinal: number;
  skill: string;
  skillName: string;
  diagnosis: { reasons?: Record<string, string[]> } | null;
  shift: string;
  label: string;
  day: string;
  start: string;
  end: string;
  breakMin: number;
  extra: boolean;
  hard: boolean;
  origin: string;
  name: string | null;
};
export type BoardData = {
  schedule: {
    id: string;
    state: string;
    version: number;
    rev: number;
    status: string;
    score: number[] | null;
    firstDay: string;
    stale: boolean;
    engine: string | null;
    ms: number | null;
    publishedAt: string | null;
  };
  slots: BoardSlot[];
  team: { id: string; name: string; maxMin: number; targetMin: number; skills: string[] }[];
  compare: { key: string; person: string | null }[];
  compareWith: string | null;
  currentPublished: string | null;
};
type Candidate = {
  person: string;
  name: string;
  skills: string[];
  eligible: boolean;
  reasons: { code: string; text: string }[];
  minutesAfter: number;
  minutesBefore: number;
  max: number;
  target: number;
  current: boolean;
};

const hm = (iso: string, zone: string) =>
  new Intl.DateTimeFormat("fa-IR", {
    timeZone: zone,
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).format(new Date(iso));
const minuteOf = (iso: string, zone: string) => {
  const p = new Intl.DateTimeFormat("en-GB", {
    timeZone: zone,
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).format(new Date(iso));
  const [h, m] = p.split(":").map(Number);
  return h * 60 + m;
};
const work = (s: BoardSlot) => (new Date(s.end).getTime() - new Date(s.start).getTime()) / 60000 - s.breakMin;

export function Board({
  branch,
  zone,
  today,
  data,
  openSlot,
}: {
  branch: string;
  zone: string;
  today: string;
  data: BoardData;
  openSlot?: string;
}) {
  const router = useRouter();
  const { schedule } = data;
  const editable = schedule.state === "draft";
  const [rev, setRev] = useState(schedule.rev);
  const [skill, setSkill] = useState("");
  const [gapsOnly, setGapsOnly] = useState(false);
  const days = useMemo(
    () => Array.from({ length: 7 }, (_, i) => addDays(schedule.firstDay, i)),
    [schedule.firstDay],
  );
  const [day, setDay] = useState(() => Math.max(0, days.indexOf(today)));
  const [open, setOpen] = useState<BoardSlot | null>(() => data.slots.find((s) => s.id === openSlot) ?? null);
  const [undo, setUndo] = useState<{ slot: string; person: string | null; locked: boolean } | null>(null);

  const before = useMemo(() => new Map(data.compare.map((c) => [c.key, c.person])), [data.compare]);
  const changed = (s: BoardSlot) =>
    data.compareWith !== null &&
    before.size > 0 &&
    (before.get(`${s.origin}|${s.skill}|${s.ordinal}`) ?? null) !== s.person;
  const skills = [...new Set(data.slots.map((s) => s.skillName))];
  const gaps = data.slots.filter((s) => !s.person);
  const filled = data.slots.length - gaps.length;
  const totalMin = data.slots.reduce((n, s) => n + (s.person ? work(s) : 0), 0);
  const locks = data.slots.filter((s) => s.locked);

  type Row = {
    key: string;
    label: string;
    time: string;
    skill: string;
    extra: boolean;
    startMin: number;
    slots: BoardSlot[];
  };
  const rows = useMemo(() => {
    const m = new Map<string, Row>();
    for (const s of data.slots) {
      const time = `${hm(s.start, zone)} تا ${hm(s.end, zone)}`;
      const key = `${s.extra ? "x" : "t"}|${s.label}|${time}|${s.skillName}`;
      if (!m.has(key))
        m.set(key, {
          key,
          label: s.label,
          time,
          skill: s.skillName,
          extra: s.extra,
          startMin: minuteOf(s.start, zone),
          slots: [],
        });
      m.get(key)!.slots.push(s);
    }
    return [...m.values()].sort(
      (a, b) =>
        Number(a.extra) - Number(b.extra) ||
        a.startMin - b.startMin ||
        a.label.localeCompare(b.label, "fa") ||
        a.skill.localeCompare(b.skill, "fa"),
    );
  }, [data.slots, zone]);
  const shown = rows.filter(
    (r) => (!skill || r.skill === skill) && (!gapsOnly || r.slots.some((s) => !s.person)),
  );
  const tone = (r: { extra: boolean; startMin: number }) =>
    r.extra ? "purple" : r.startMin < 12 * 60 ? "green" : "blue";

  useEffect(() => setRev(schedule.rev), [schedule.rev]);

  async function patch(
    slot: string,
    person: string | null,
    locked: boolean,
    prev?: { person: string | null; locked: boolean },
  ) {
    try {
      const r = await call<{ rev: number }>(
        "PATCH",
        `/api/v1/branches/${branch}/schedules/${schedule.id}/slots/${slot}`,
        { person, locked },
        { idem: true, rev },
      );
      setRev(r.rev);
      setUndo(prev ? { slot, ...prev } : null);
      toast(prev ? "تغییر در پیش‌نویس ذخیره شد" : "تغییر قبلی بازگردانده شد");
      setOpen(null);
      router.refresh();
      return true;
    } catch (e) {
      if (e instanceof ApiError && e.code === "STALE_REVISION") {
        toast("پیش‌نویس در جای دیگری تغییر کرده است؛ دادهٔ تازه دریافت شد", "err");
        router.refresh();
      } else toast(errorText(e), "err");
      return false;
    }
  }

  const cell = (s: BoardSlot, r: Row) => (
    <button
      key={s.id}
      type="button"
      className={`cell ${s.person ? tone(r) : "gap"} ${changed(s) ? "changed" : ""}`}
      onClick={() => setOpen(s)}
      aria-label={`${faDay(s.day, { weekday: true })}، ${r.skill}، ${r.time}: ${s.name ?? "جای خالی"}${s.locked ? "، قفل" : ""}`}
    >
      {s.person ? (
        <span>
          {s.name} {s.locked && <Icon name="lock" size={13} />}
        </span>
      ) : (
        <span>＋ انتخاب نیرو</span>
      )}
      <small>{r.time}</small>
    </button>
  );

  const hours = data.team
    .map((p) => ({ ...p, min: data.slots.reduce((n, s) => n + (s.person === p.id ? work(s) : 0), 0) }))
    .filter((p) => p.skills.length || p.min);

  return (
    <>
      <div className="between title">
        <div>
          <div className="row wrap">
            <h1>برنامهٔ شیفت‌ها</h1>
            <span className={`badge ${SCHEDULE_STATE_FA[schedule.state][1]}`}>
              {SCHEDULE_STATE_FA[schedule.state][0]} {faDigits(schedule.version)}
            </span>
          </div>
          <p>
            {faDay(schedule.firstDay)} تا {faDay(addDays(schedule.firstDay, 6), { year: true })} ·{" "}
            {schedule.status === "manual" ? "ویرایش دستی" : (STATUS_FA[schedule.status] ?? schedule.status)}
            {schedule.ms != null && ` · ${faDigits((schedule.ms / 1000).toFixed(1))} ثانیه`}
          </p>
        </div>
        <div className="row wrap">
          <Link className="btn link" href={`/manage/${branch}/schedules?week=${schedule.firstDay}`}>
            نسخه‌ها
          </Link>
          {undo && editable && (
            <button className="btn outline" onClick={() => patch(undo.slot, undo.person, undo.locked)}>
              واگرد
            </button>
          )}
          {schedule.state !== "archived" && (
            <GenerateButton
              branch={branch}
              week={schedule.firstDay}
              base={schedule.id}
              locked={locks.filter((s) => s.person).map((s) => s.id)}
              label={editable ? "چیدمان خودکار" : "پیش‌نویس تازه از این نسخه"}
            />
          )}
          {editable && (
            <Link className="btn primary" href={`/manage/${branch}/schedules/${schedule.id}/publish`}>
              <Icon name="send" />
              بازبینی انتشار
            </Link>
          )}
        </div>
      </div>
      {schedule.state === "archived" && (
        <p className="banner warn">این نسخهٔ قدیمی فقط خواندنی است. برای تغییر، نسخهٔ جاری را باز کنید.</p>
      )}
      {schedule.stale && editable && (
        <p className="banner warn">
          داده‌های ورودی (تیم، الگو، امکان حضور یا مرخصی) پس از ساخت این پیش‌نویس تغییر کرده است. پیش از
          انتشار دوباره اعتبارسنجی می‌شود؛ برای نتیجهٔ بهتر «چیدمان خودکار» را دوباره اجرا کنید.
        </p>
      )}
      <section className="card">
        <div className="summary">
          <span>
            <strong>{faDigits(filled)}</strong> از {faDigits(data.slots.length)} جایگاه
          </span>
          <span>
            <strong>{faHours(totalMin)}</strong> ساعت برنامه
          </span>
          <span>
            <Icon name="lock" /> {faDigits(locks.length)} قفل
          </span>
          <span className={`badge ${gaps.length ? "orange" : "green"}`}>
            {gaps.length ? `${faDigits(gaps.length)} جای خالی` : "پوشش کامل"}
          </span>
          {schedule.score && (
            <details>
              <summary className="sub">جزئیات امتیاز</summary>
              <ul className="plain">
                {schedule.score.map((v, i) => (
                  <li key={i}>
                    {SCORE_LABELS_FA[i]}: {faDigits(v)}
                  </li>
                ))}
              </ul>
            </details>
          )}
        </div>
        <div className="between toolbar">
          <div className="row wrap">
            <select
              aria-label="فیلتر مهارت"
              className="input"
              value={skill}
              onChange={(e) => setSkill(e.target.value)}
              style={{ width: "auto" }}
            >
              <option value="">همهٔ مهارت‌ها</option>
              {skills.map((s) => (
                <option key={s}>{s}</option>
              ))}
            </select>
            <button
              type="button"
              className={`btn ${gapsOnly ? "on" : "outline"}`}
              aria-pressed={gapsOnly}
              onClick={() => {
                setGapsOnly(!gapsOnly);
                if (!gapsOnly && gaps[0]) setDay(Math.max(0, days.indexOf(gaps[0].day)));
              }}
            >
              فقط کمبودها
            </button>
          </div>
          <div className="row">
            <span className="badge green">صبح</span>
            <span className="badge blue">عصر</span>
            <span className="badge purple">اضافه</span>
            {before.size > 0 && (
              <span className="badge gray">
                <i className="dot" style={{ background: "#315b96" }} /> تغییر نسبت به نسخهٔ جاری
              </span>
            )}
          </div>
        </div>
        <div className="desktop-only tablewrap">
          <table className="week">
            <caption className="sr-only">جدول هفتگی شیفت‌ها بر اساس نوبت و مهارت</caption>
            <thead>
              <tr>
                <th scope="col">نوبت / مهارت</th>
                {days.map((d, i) => (
                  <th key={d} scope="col" className={d === today ? "today" : ""}>
                    <b>{WEEKDAYS[i]}</b>
                    {faDay(d)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {shown.map((r) => (
                <tr key={r.key}>
                  <th scope="row" style={{ textAlign: "right", background: "#fff", fontWeight: 400 }}>
                    <b>{r.skill}</b>
                    <small>
                      {r.label} • <span className="nowrap">{r.time}</span>
                    </small>
                  </th>
                  {days.map((d) => {
                    const list = r.slots.filter((s) => s.day === d);
                    return (
                      <td key={d}>
                        {list.length ? (
                          <div className="stack-s">{list.map((s) => cell(s, r))}</div>
                        ) : (
                          <span className="sub">—</span>
                        )}
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="mobile-only pad">
          <div className="days" role="tablist" aria-label="روزهای هفته">
            {days.map((d, i) => (
              <button
                key={d}
                role="tab"
                aria-selected={day === i}
                className={`btn ${day === i ? "on" : ""}`}
                onClick={() => setDay(i)}
              >
                {WEEKDAYS[i][0]}
                <b>{faDayNumber(d)}</b>
              </button>
            ))}
          </div>
          <b className="mt" style={{ display: "block" }}>
            {faDay(days[day], { weekday: true })}
          </b>
          {shown.flatMap((r) =>
            r.slots
              .filter((s) => s.day === days[day])
              .map((s) => (
                <div className="slotrow" key={s.id}>
                  <span>
                    {r.skill} • {r.time}
                  </span>
                  {cell(s, r)}
                </div>
              )),
          )}
        </div>
        {shown.length === 0 && <p className="box gray">در این فیلتر جای خالی وجود ندارد.</p>}
        <div className="between legend pad">
          <small className="sub">برای تغییر نیرو یا قفل کردن جایگاه، روی شیفت بزنید.</small>
          {gaps[0] && (
            <button className="btn link" onClick={() => setOpen(gaps[0])}>
              بررسی جای خالی <Icon name="left" />
            </button>
          )}
        </div>
      </section>

      <section className="card mt" aria-labelledby="hrs">
        <div className="between panelhead">
          <h2 id="hrs">ساعات هفتگی تیم</h2>
          <small className="sub">برنامه‌ریزی‌شده / سقف ساعت</small>
        </div>
        <div className="hours">
          {hours.map((p) => (
            <div key={p.id}>
              <div className="between">
                <div className="person">
                  <span className={`avatar ${toneFor(p.id)}`}>{initials(p.name)}</span>
                  <div>
                    <b>{p.name}</b>
                    <small>{p.skills.join("، ")}</small>
                  </div>
                </div>
                <b className="tnum">
                  {faHours(p.min)} / {faHours(p.maxMin)}
                </b>
              </div>
              <div
                className={`bar ${p.min > p.maxMin ? "over" : ""}`}
                role="meter"
                aria-valuemin={0}
                aria-valuemax={p.maxMin}
                aria-valuenow={p.min}
                aria-label={`ساعات ${p.name}`}
              >
                <div style={{ width: `${Math.min(100, (p.min * 100) / Math.max(1, p.maxMin))}%` }} />
              </div>
              {p.targetMin > 0 && <small className="sub">هدف {faHours(p.targetMin)} ساعت</small>}
            </div>
          ))}
        </div>
      </section>

      <SlotDrawer
        branch={branch}
        zone={zone}
        slot={open}
        editable={editable}
        onClose={() => setOpen(null)}
        onSave={(person, locked) =>
          open ? patch(open.id, person, locked, { person: open.person, locked: open.locked }) : undefined
        }
      />
    </>
  );
}

function SlotDrawer({
  branch,
  zone,
  slot,
  editable,
  onClose,
  onSave,
}: {
  branch: string;
  zone: string;
  slot: BoardSlot | null;
  editable: boolean;
  onClose: () => void;
  onSave: (person: string | null, locked: boolean) => Promise<boolean> | undefined;
}) {
  const [list, setList] = useState<Candidate[] | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [sel, setSel] = useState<string | null>(null);
  const [locked, setLocked] = useState(false);
  const [busy, setBusy] = useState(false);
  const [now] = useState(() => Date.now());
  useEffect(() => {
    if (!slot) return;
    setList(null);
    setErr(null);
    setSel(slot.person);
    setLocked(slot.locked);
    const ac = new AbortController();
    call<{ candidates: Candidate[] }>(
      "GET",
      `/api/v1/branches/${branch}/slots/${slot.id}/candidates`,
      undefined,
      { signal: ac.signal },
    )
      .then((r) => setList(r.candidates))
      .catch((e) => (e as Error).name !== "AbortError" && setErr(errorText(e)));
    return () => ac.abort();
  }, [slot, branch]);
  if (!slot)
    return (
      <Dialog open={false} onClose={onClose} title="" drawer>
        {null}
      </Dialog>
    );
  const ok = list?.filter((c) => c.eligible) ?? [];
  const no = list?.filter((c) => !c.eligible) ?? [];
  const future = new Date(slot.start).getTime() > now;
  return (
    <Dialog open onClose={onClose} title="جزئیات جایگاه" drawer>
      <div className={`box ${slot.extra ? "purple" : "green"}`}>
        <h3>
          {faDay(slot.day, { weekday: true })} • {slot.skillName}
        </h3>
        {hm(slot.start, zone)} تا {hm(slot.end, zone)} | {slot.label}
        {slot.breakMin > 0 && ` | استراحت ${faDigits(slot.breakMin)} دقیقه`}
        {slot.hard && <span className="badge orange">نوبت سخت</span>}
      </div>
      {!editable ? (
        <div className="stack-s">
          <p>
            این نسخه منتشر یا بایگانی شده و فقط خواندنی است.{" "}
            {slot.name ? `منتخب: ${slot.name}` : "این جایگاه خالی است."}
          </p>
          {!slot.person && future && (
            <Link className="btn primary" href={`/manage/${branch}/coverage/${slot.id}`}>
              ارسال پیشنهاد جایگزینی
            </Link>
          )}
        </div>
      ) : slot.locked ? (
        <p className="sub">
          این جایگاه قفل است و چیدمان خودکار آن را تغییر نمی‌دهد. برای تغییر نیرو ابتدا قفل را بردارید.
        </p>
      ) : (
        <p className="sub">گزینه‌ها بر اساس فاصله از ساعت هدف، چرخش نوبت سخت و ترجیح مرتب شده‌اند.</p>
      )}
      {err && <p className="banner err">{err}</p>}
      {!list && !err && (
        <div className="skeleton" style={{ height: 120 }} aria-label="در حال دریافت گزینه‌ها" />
      )}
      {list && (
        <>
          <div role="radiogroup" aria-label="نیروهای مجاز">
            {ok.length === 0 && (
              <p className="box orange">
                برای این جایگاه نیروی مجاز پیدا نشد. علت هر نفر در فهرست پایین آمده است.
              </p>
            )}
            {ok.map((c, i) => (
              <button
                key={c.person}
                type="button"
                role="radio"
                aria-checked={sel === c.person}
                className={`candidate ${sel === c.person ? "sel" : ""}`}
                disabled={!editable || slot.locked}
                onClick={() => setSel(c.person)}
              >
                <span className={`avatar ${toneFor(c.person)}`}>{initials(c.name)}</span>
                <span className="stack-s grow">
                  <b>{c.name}</b>
                  <small>
                    {faHours(c.current ? c.minutesBefore : c.minutesAfter)} ساعت{" "}
                    {c.current ? "" : "پس از انتخاب"} از سقف {faHours(c.max)}
                  </small>
                </span>
                {c.current ? (
                  <span className="badge">فعلی</span>
                ) : i === 0 ? (
                  <span className="badge">پیشنهادی</span>
                ) : null}
              </button>
            ))}
          </div>
          {editable && (
            <>
              <label className="check">
                <input
                  type="checkbox"
                  checked={locked}
                  disabled={!sel}
                  onChange={(e) => setLocked(e.target.checked)}
                />{" "}
                قفل در چیدمان خودکار
              </label>
              <div className="actions">
                <button
                  className="btn primary"
                  disabled={
                    busy ||
                    (!slot.locked && sel === slot.person && locked === slot.locked) ||
                    (!!slot.locked && locked)
                  }
                  onClick={async () => {
                    setBusy(true);
                    await onSave(sel, locked && !!sel);
                    setBusy(false);
                  }}
                >
                  {busy && <span className="spin" aria-hidden="true" />}
                  ذخیرهٔ تغییر
                </button>
                {slot.person && !slot.locked && (
                  <button
                    className="btn outline"
                    disabled={busy}
                    onClick={async () => {
                      setBusy(true);
                      await onSave(null, false);
                      setBusy(false);
                    }}
                  >
                    خالی کردن
                  </button>
                )}
              </div>
            </>
          )}
          {no.length > 0 && (
            <div className="box gray">
              <b>افراد غیرمجاز</b>
              {no.map((c) => (
                <div className="between" key={c.person} style={{ marginTop: 10 }}>
                  {c.name}
                  <small>{c.reasons.map((r) => r.text).join("، ")}</small>
                </div>
              ))}
            </div>
          )}
        </>
      )}
    </Dialog>
  );
}
