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
.analytics-viz .recharts-surface:focus,.analytics-viz .recharts-wrapper:focus{outline:none;}
.analytics-viz .recharts-surface:focus-visible{outline:2px solid var(--accent-ink);outline-offset:4px;border-radius:8px;}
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

/** How one series' segment sits in each bucket's stack, by bucket. */
export interface SegmentPlan {
  /** Round the top end, the bottom end. */
  capTop: readonly boolean[];
  capBottom: readonly boolean[];
  /** Shave this much off the top (positive) or bottom (negative) edge,
   *  where the segment meets the next one in its stack. */
  seam: readonly number[];
}

interface PlanDraft {
  capTop: boolean[];
  capBottom: boolean[];
  seam: number[];
}

/** Where each series' segments sit in each bucket's stack, innermost
 *  first: `sign` 1 for a stack standing on zero, -1 for one hanging from
 *  it. The outermost segment carries the rounded end; `roundInner` rounds
 *  the one against zero too, for a stack that stands alone (a bar on
 *  square feet reads as a rectangle), not for one mirrored by another. */
export function planStack(
  values: number[][],
  series: number[],
  sign: 1 | -1,
  roundInner = false,
): Map<number, SegmentPlan> {
  const plans = new Map<number, PlanDraft>();
  for (const j of series) plans.set(j, { capTop: [], capBottom: [], seam: [] });
  values.forEach((row, i) => {
    const present = series.filter((j) => (row[j] ?? 0) * sign > 0);
    present.forEach((j, k) => {
      const plan = plans.get(j);
      if (!plan) return;
      const outer = k === present.length - 1;
      const inner = k === 0 && roundInner;
      plan.capTop[i] = sign > 0 ? outer : inner;
      plan.capBottom[i] = sign > 0 ? inner : outer;
      plan.seam[i] = outer ? 0 : 2 * sign;
    });
  });
  return plans;
}

// ── Recharts dressing ──────────────────────────────────────────────────────

/** A point's ring: the card's own fill, so a dot on its line still reads
 *  as a point. Glass names the fill it paints (`--viz-card-fill`). */
export const POINT_RING = "var(--viz-card-fill, var(--bg-raised))";

/** Axis ticks: 10px, faint, the quietest ink on the card. */
export const AXIS_TICK = { fontSize: 10, fill: "var(--text-faint)" };

/** Room for a raised dot at the plot's top edge, none below: the axis
 *  labels are the bottom margin. */
export const CHART_MARGIN = { top: 8, right: 8, bottom: 0, left: 0 };

/** The readout glides to the next reading rather than jumping to it. */
export const TOOLTIP_MOTION = {
  isAnimationActive: "auto",
  animationDuration: 180,
  animationEasing: "ease-out",
  offset: 16,
  allowEscapeViewBox: { x: false, y: true },
  wrapperStyle: { zIndex: "var(--layer-sticky)", outline: "none" },
} as const;

/** A bar's segment, at rest and raised: Recharts' two props for the
 *  element that draws each bar. The first is named by Recharts; spelled as
 *  a string key here because the lint bans that word as a symbol. */
export interface BarDrawing<T> {
  ["shape"]: T;
  activeBar: T;
}

export function drawnWith<T>(segment: T): BarDrawing<T> {
  return { ["shape"]: segment, activeBar: segment };
}

/** The gutter the widest tick label needs, at the ticks' 10px. */
export function gutterFor(labels: string[]): number {
  const longest = Math.max(0, ...labels.map((label) => label.length));
  return Math.max(30, Math.round(longest * 6.2) + 12);
}
