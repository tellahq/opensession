// Pure helpers behind the chart kit (components/viz/): the validated
// palette, number and date formats, tick scales and bar geometry. Kept apart
// from the components so those files export components only.

// Validated categorical palette (8 slots, CVD-safe adjacent order) — dark
// values are the default theme, light overrides under html[data-theme].
// Order matters: it's the CVD-safety mechanism, so series always take slots
// in ascending order and a 9th series folds into "Other" (neutral gray).
export const VIZ_STYLE = `
.analytics-viz{--viz-1:#3987e5;--viz-2:#008300;--viz-3:#d55181;--viz-4:#c98500;--viz-5:#199e70;--viz-6:#d95926;--viz-7:#9085e9;--viz-8:#e66767;--viz-other:#757575;}
html[data-theme="light"] .analytics-viz{--viz-1:#2a78d6;--viz-2:#008300;--viz-3:#e87ba4;--viz-4:#eda100;--viz-5:#1baf7a;--viz-6:#eb6834;--viz-7:#4a3aa7;--viz-8:#e34948;}
`;
/** The class that scopes the palette; put it on the dashboard's root. */
export const VIZ_CLASS = "analytics-viz";

/** Series take palette slots in ascending order (1-8). */
export const slot = (i: number) => `var(--viz-${i})`;
export const OTHER_COLOR = "var(--viz-other)";

export const compactFmt = new Intl.NumberFormat("en", {
  notation: "compact",
  maximumFractionDigits: 1,
});
export const fmt = (n: number) => compactFmt.format(n);

export function shortDate(iso: string): string {
  return new Intl.DateTimeFormat(undefined, {
    month: "short",
    day: "numeric",
    timeZone: "UTC",
  }).format(new Date(`${iso.slice(0, 10)}T00:00:00Z`));
}

export function niceTicks(max: number, count = 3): number[] {
  if (max <= 0) return [];
  const raw = max / count;
  const mag = 10 ** Math.floor(Math.log10(raw));
  const norm = raw / mag;
  const step = (norm <= 1 ? 1 : norm <= 2 ? 2 : norm <= 5 ? 5 : 10) * mag;
  const ticks: number[] = [];
  for (let t = step; t <= max + step * 0.001; t += step) ticks.push(t);
  return ticks;
}

/** A bar with independently rounded ends. In a stack the top segment carries
 *  the cap, the bottom one the foot, and a lone segment carries both, so the
 *  silhouette is round at each end however many colors it is made of. Radii
 *  clamp to the bar's own half-width and half-height, so a narrow bar or a
 *  nearly-empty day goes fully domed rather than notched. */
export function roundedBar(
  x: number,
  y: number,
  w: number,
  h: number,
  rTop: number,
  rBottom: number,
): string {
  const t = Math.min(rTop, w / 2, h / 2);
  const b = Math.min(rBottom, w / 2, h / 2);
  return `M${x},${y + h - b} L${x},${y + t} Q${x},${y} ${x + t},${y} L${x + w - t},${y} Q${x + w},${y} ${x + w},${y + t} L${x + w},${y + h - b} Q${x + w},${y + h} ${x + w - b},${y + h} L${x + b},${y + h} Q${x},${y + h} ${x},${y + h - b} Z`;
}

/** Evenly stepped ticks covering [min, max] on a 1/2/5 grid. */
/** A scale's ends and the ticks between them, both ends included. */
export interface NiceRange {
  lo: number;
  hi: number;
  ticks: number[];
}

export function niceRange(min: number, max: number, count = 4): NiceRange {
  if (!Number.isFinite(min) || !Number.isFinite(max))
    return { lo: 0, hi: 1, ticks: [0, 1] };
  if (min === max) {
    const pad = Math.abs(min) * 0.1 || 1;
    min -= pad;
    max += pad;
  }
  const raw = (max - min) / count;
  const mag = 10 ** Math.floor(Math.log10(raw));
  const norm = raw / mag;
  const step = (norm <= 1 ? 1 : norm <= 2 ? 2 : norm <= 5 ? 5 : 10) * mag;
  const lo = Math.floor(min / step) * step;
  const hi = Math.ceil(max / step) * step;
  const ticks: number[] = [];
  for (let t = lo; t <= hi + step * 0.001; t += step)
    ticks.push(Math.round(t / step) * step);
  return { lo, hi, ticks };
}
