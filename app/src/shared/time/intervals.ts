/** Half-open integer intervals [a,b). */
export type Span = [number, number];

export const overlaps = (x: Span, y: Span, gap = 0) => x[0] < y[1] + gap && y[0] < x[1] + gap;
export const covers = (outer: Span, inner: Span) => outer[0] <= inner[0] && outer[1] >= inner[1];

/** Merge overlapping or touching spans. */
export function merge(spans: Span[]): Span[] {
  const s = spans.filter(([a, b]) => b > a).sort((p, q) => p[0] - q[0] || p[1] - q[1]);
  const out: Span[] = [];
  for (const [a, b] of s) {
    const last = out[out.length - 1];
    if (last && a <= last[1]) last[1] = Math.max(last[1], b);
    else out.push([a, b]);
  }
  return out;
}

/** Subtract `cut` spans from `base`. */
export function subtract(base: Span[], cut: Span[]): Span[] {
  let cur = merge(base);
  for (const [c0, c1] of merge(cut)) {
    const next: Span[] = [];
    for (const [a, b] of cur) {
      if (c1 <= a || c0 >= b) next.push([a, b]);
      else {
        if (c0 > a) next.push([a, c0]);
        if (c1 < b) next.push([c1, b]);
      }
    }
    cur = next;
  }
  return cur;
}

export const total = (spans: Span[]) => merge(spans).reduce((n, [a, b]) => n + (b - a), 0);
