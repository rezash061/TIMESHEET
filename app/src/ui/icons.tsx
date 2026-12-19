/** Icon set ported from the supplied prototype (stroke icons, 24px grid). */
const P = {
  home: "M3 3h7v7H3z M14 3h7v7h-7z M3 14h7v7H3z M14 14h7v7h-7z",
  cal: "M5 5h14q2 0 2 2v12q0 2-2 2H5q-2 0-2-2V7q0-2 2-2M7 3v4m10-4v4M3 10h18M8 14h2m4 0h2m-8 3h2",
  team: "M15 21v-2a6 5 0 0 0-12 0v2M13 7a4 4 0 1 1-8 0 4 4 0 0 1 8 0M17 4q6 3 0 7m1 4q4 1 4 6",
  order: "M5 3l3 2 4-2 4 2 3-2v18l-3-2-4 2-4-2-3 2zM9 10h6m-6 4h5",
  cup: "M3 8h14v5a7 7 0 0 1-14 0zM17 9h2a3 3 0 0 1-2 6M2 21h17M6 3v2m4-2v2m4-2v2",
  bell: "M4 17h16l-2-4V9a6 6 0 0 0-12 0v4zM10 20q2 2 4 0M12 2v1",
  chart: "M4 4v16h17M9 15v-4m5 4V5m5 10V8",
  clock: "M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0M12 7v5l3 2",
  leaf: "M3 21 16 8M6 18C-2 5 14 6 21 3c0 11-2 19-15 15",
  left: "M19 12H5m6-6-6 6 6 6",
  next: "m15 6-6 6 6 6",
  prev: "m9 6 6 6-6 6",
  x: "M6 6l12 12M6 18 18 6",
  ok: "m4 12 5 5L20 6",
  warn: "M12 3 2 20h20zM12 9v4m0 3v.2",
  lock: "M6 10h12v11H6zM8 10V7a4 4 0 0 1 8 0v3M12 14v3",
  auto: "M10 4l2.2 6L18 12l-5.8 2L10 21l-2.2-7L2 12l5.8-2zM19 2v6m-3-3h6",
  cash: "M3 6h18v13H3zM15 12.5a3 3 0 1 1-6 0 3 3 0 0 1 6 0M6 12v1m12-1v1",
  gear: "M4 6h16M4 12h16M4 18h16M8 4v4m8 2v4m-6 2v4",
  send: "M21 3 3 10l8 3 3 8zM11 13 21 3",
  qr: "M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h3v3h-3zM18 18h3v3h-3zM14 20h2M20 14v2",
  print: "M6 9V3h12v6M6 18H3v-8h18v8h-3M6 14h12v7H6z",
  plus: "M12 5v14M5 12h14",
  user: "M20 21a8 8 0 0 0-16 0M16 7a4 4 0 1 1-8 0 4 4 0 0 1 8 0",
  out: "M15 4h4v16h-4M10 8l-4 4 4 4M6 12h10",
  camera: "M4 7h3l2-3h6l2 3h3v13H4zM15.5 13a3.5 3.5 0 1 1-7 0 3.5 3.5 0 0 1 7 0",
  key: "M15 9a4 4 0 1 1-8 0 4 4 0 0 1 8 0M14 12l7 7M18 16l2-2",
  share: "M4 12v8h16v-8M12 3v13M7 8l5-5 5 5",
  menu: "M4 6h16M4 12h16M4 18h10",
  more: "M5 12h.01M12 12h.01M19 12h.01",
  refresh: "M20 11a8 8 0 1 0-2 6M20 4v7h-7",
  coffee: "M4 9h12v6a5 5 0 0 1-5 5H9a5 5 0 0 1-5-5zM16 11h2a2 2 0 0 1 0 4h-2",
} as const;

export type IconName = keyof typeof P;

export function Icon({ name, size, className }: { name: IconName; size?: number; className?: string }) {
  return (
    <svg
      aria-hidden="true"
      className={className ? `i ${className}` : "i"}
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d={P[name]} />
    </svg>
  );
}

export function Ic({ name, tone = "" }: { name: IconName; tone?: string }) {
  return (
    <span className={`ic ${tone}`}>
      <Icon name={name} />
    </span>
  );
}

export function Logo({ size = 40 }: { size?: number }) {
  return (
    <svg viewBox="0 0 40 44" width={size} height={size * 1.1} aria-hidden="true">
      <rect width="40" height="44" rx="13" fill="#11563f" />
      <path d="M20 5C13 15 7 22 10 29Q12 34 18 35L20 15 22 35Q29 34 30 28C32 20 24 12 20 5" fill="#d2edb7" />
      <path d="M20 33v5" stroke="white" strokeWidth="2" />
    </svg>
  );
}
