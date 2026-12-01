// Pure helpers behind the chart kit (components/viz/): the validated
// palette, number and date formats, tick scales and bar geometry. Kept apart
// from the components so those files export components only.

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

/** How a stacked bar is cut: every segment is its own capsule, parted from
 *  the next by a small gap, so a day's mix reads as a stack of soft
 *  pieces rather than slices of a rectangle. */
export const STACK_GAP = 2;
export const capsuleRadius = (barW: number) => barW / 2;

/** A line through `points` (sorted by x) as monotone cubic segments
 *  (Fritsch-Carlson): it bends softly between readings but never past one,
 *  so a peak or a flat run is drawn exactly where the data puts it. */
export function smoothPath(points: Array<[number, number]>): string {
  const n = points.length;
  if (n === 0) return "";
  if (n < 3)
    return points.map(([x, y], i) => `${i ? "L" : "M"}${x},${y}`).join(" ");
  const dx: number[] = [];
  const slope: number[] = [];
  for (let i = 0; i < n - 1; i++) {
    dx.push(points[i + 1][0] - points[i][0]);
    slope.push(dx[i] ? (points[i + 1][1] - points[i][1]) / dx[i] : 0);
  }
  const tangent = [slope[0]];
  for (let i = 1; i < n - 1; i++)
    tangent.push(
      slope[i - 1] * slope[i] <= 0 ? 0 : (slope[i - 1] + slope[i]) / 2,
    );
  tangent.push(slope[n - 2]);
  for (let i = 0; i < n - 1; i++) {
    if (slope[i] === 0) {
      tangent[i] = 0;
      tangent[i + 1] = 0;
      continue;
    }
    const a = tangent[i] / slope[i];
    const b = tangent[i + 1] / slope[i];
    const len = a * a + b * b;
    if (len > 9) {
      const t = 3 / Math.sqrt(len);
      tangent[i] = t * a * slope[i];
      tangent[i + 1] = t * b * slope[i];
    }
  }
  let d = `M${points[0][0]},${points[0][1]}`;
  for (let i = 0; i < n - 1; i++) {
    const [x0, y0] = points[i];
    const [x1, y1] = points[i + 1];
    const h = dx[i] / 3;
    d += ` C${x0 + h},${y0 + tangent[i] * h} ${x1 - h},${y1 - tangent[i + 1] * h} ${x1},${y1}`;
  }
  return d;
}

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
