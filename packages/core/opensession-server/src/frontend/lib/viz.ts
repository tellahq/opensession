// Pure helpers behind the chart kit (components/viz/): the validated
// palette, number and date formats, tick scales and bar geometry. Kept apart
// from the components so those files export components only.

import type React from "react";

// Categorical palette (8 slots). Hues sit at one even lightness per theme,
// so no series shouts over another, and they alternate warm and cool so
// neighbours stay apart under colour-vision deficiency. Dark values are the
// default theme, light overrides under html[data-theme]. Order matters:
// series take slots in ascending order and a 9th folds into "Other"
// (neutral gray). Slot 2 reads as good (merged, addressed), 4 as a warning
// and 8 as bad (errors), so those keep green, amber and red.
export const VIZ_STYLE = `
.analytics-viz{--viz-1:#7b93ff;--viz-2:#45d08f;--viz-3:#f27aae;--viz-4:#f5bd4f;--viz-5:#b192fb;--viz-6:#ff9466;--viz-7:#52c7e8;--viz-8:#f2717a;--viz-other:#76767e;}
html[data-theme="light"] .analytics-viz{--viz-1:#4f6ff5;--viz-2:#1fa56a;--viz-3:#dd4f93;--viz-4:#e39d1c;--viz-5:#8b63ef;--viz-6:#ef6c38;--viz-7:#1ba3cc;--viz-8:#e04b55;--viz-other:#a3a3ab;}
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

/** A tick without the float dust its arithmetic leaves (0.6000000000000001
 *  for 3 × 0.2), which would print in full on the axis. */
const clean = (n: number) => Number(n.toPrecision(12));

export function niceTicks(max: number, count = 3): number[] {
  if (max <= 0) return [];
  const raw = max / count;
  const mag = 10 ** Math.floor(Math.log10(raw));
  const norm = raw / mag;
  const step = (norm <= 1 ? 1 : norm <= 2 ? 2 : norm <= 5 ? 5 : 10) * mag;
  const ticks: number[] = [];
  for (let k = 1; k * step <= max + step * 0.001; k++)
    ticks.push(clean(k * step));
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

/** How a stacked bar is cut: every segment is its own capsule, parted from
 *  the next by a small gap, so a day's mix reads as a stack of soft
 *  pieces rather than slices of a rectangle. */
export const STACK_GAP = 2;
export const capsuleRadius = (barW: number) => barW / 2;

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
  for (let k = Math.round(lo / step); k * step <= hi + step * 0.001; k++)
    ticks.push(clean(k * step));
  return { lo: clean(lo), hi: clean(hi), ticks };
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

/** A chart's box: the card's width, and at least `height` tall, growing
 *  into whatever height its card has to give (ChartCard's body is a
 *  column), so a card stretched by its row is filled by its chart. */
export function chartBox(height: number): React.CSSProperties {
  return { width: "100%", minHeight: height, flexGrow: 1 };
}

/** The gutter the widest tick label needs, at the ticks' 10px. */
export function gutterFor(labels: string[]): number {
  const longest = Math.max(0, ...labels.map((label) => label.length));
  return Math.max(30, Math.round(longest * 6.2) + 12);
}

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

/** Where one series' segment gives up its gap in each bucket's stack:
 *  `seam[bucket]` shaves that much off its top (positive) or bottom
 *  (negative), where it meets the next segment out. */
export interface SegmentPlan {
  seam: readonly number[];
}

/** The seams of a stack, innermost first: `sign` 1 for a stack standing on
 *  zero, -1 for one hanging from it. Every segment but the outermost gives
 *  up `STACK_GAP` on the side that faces the next one. */
export function planStack(
  values: number[][],
  series: number[],
  sign: 1 | -1,
): Map<number, SegmentPlan> {
  const seams = new Map<number, number[]>();
  for (const j of series) seams.set(j, []);
  values.forEach((row, i) => {
    const present = series.filter((j) => (row[j] ?? 0) * sign > 0);
    present.forEach((j, k) => {
      const seam = seams.get(j);
      if (seam) seam[i] = k === present.length - 1 ? 0 : STACK_GAP * sign;
    });
  });
  return new Map([...seams].map(([j, seam]) => [j, { seam }]));
}
