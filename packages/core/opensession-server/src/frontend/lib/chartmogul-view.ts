// What the ChartMogul page (components/ChartMogul.tsx) shows, worked out from
// the summary the server sends: money in the account's currency, period
// labels that fit the range's buckets, the change over the range, and the
// snapshot an Ask session starts from.

import type {
  ChartMogulActivityType,
  ChartMogulInterval,
  ChartMogulPoint,
  ChartMogulRange,
  ChartMogulSummary,
} from "./api/chartmogul";
import { slot } from "./viz";

export const CHARTMOGUL_RANGES: Array<{
  value: ChartMogulRange;
  label: string;
}> = [
  { value: "30d", label: "30D" },
  { value: "90d", label: "90D" },
  { value: "12m", label: "12M" },
  { value: "24m", label: "24M" },
];

export function isChartMogulRange(value: string): value is ChartMogulRange {
  return CHARTMOGUL_RANGES.some((range) => range.value === value);
}

/** Each kind of MRR movement, in the order ChartMogul lists them, with the
 *  palette slot it keeps on every chart and list on the page. */
export const MOVEMENT_KINDS: Array<{
  type: ChartMogulActivityType;
  label: string;
  short: string;
  color: string;
}> = [
  {
    type: "new_biz",
    label: "New business",
    short: "New",
    color: slot(1),
  },
  { type: "expansion", label: "Expansion", short: "Expansion", color: slot(5) },
  {
    type: "reactivation",
    label: "Reactivation",
    short: "Reactivation",
    color: slot(7),
  },
  {
    type: "contraction",
    label: "Contraction",
    short: "Contraction",
    color: slot(4),
  },
  { type: "churn", label: "Churn", short: "Churn", color: slot(8) },
];

export function movementKind(type: ChartMogulActivityType) {
  return MOVEMENT_KINDS.find((kind) => kind.type === type)!;
}

export interface MoneyFormat {
  /** Whole units: $347,497. */
  full: (n: number) => string;
  /** $4.2M above ten thousand, whole units below. */
  compact: (n: number) => string;
  /** The same with a sign, for a change: +$1.2K, −$486. */
  signed: (n: number) => string;
  /** For the axis gutter. */
  tick: (n: number) => string;
}

export function moneyFormat(currency: string): MoneyFormat {
  const safe = /^[A-Z]{3}$/.test(currency) ? currency : "USD";
  const full = new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: safe,
    maximumFractionDigits: 0,
  });
  const cents = new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: safe,
    maximumFractionDigits: 2,
  });
  const compact = new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: safe,
    notation: "compact",
    maximumFractionDigits: 1,
  });
  const fmtCompact = (n: number) =>
    Math.abs(n) >= 10_000
      ? compact.format(n)
      : Math.abs(n) >= 100 || Number.isInteger(n)
        ? full.format(n)
        : cents.format(n);
  return {
    full: (n) => full.format(Math.round(n)),
    compact: fmtCompact,
    signed: (n) =>
      n > 0
        ? `+${fmtCompact(n)}`
        : n < 0
          ? `−${fmtCompact(-n)}`
          : fmtCompact(0),
    tick: (n) => (Math.abs(n) >= 1000 ? compact.format(n) : full.format(n)),
  };
}

export const fmtCount = (n: number) => Math.round(n).toLocaleString("en-US");
export const fmtRate = (n: number) => `${n.toFixed(1)}%`;

const utc = (iso: string) => new Date(`${iso.slice(0, 10)}T00:00:00Z`);

/** An axis label for one bucket. */
export function bucketLabel(
  iso: string,
  interval: ChartMogulInterval,
  spansYears: boolean,
): string {
  const options: Intl.DateTimeFormatOptions = {
    month: "short",
    timeZone: "UTC",
  };
  if (interval !== "month") options.day = "numeric";
  else if (spansYears) options.year = "2-digit";
  return new Intl.DateTimeFormat("en-US", options).format(utc(iso));
}

/** The same bucket named in full, for a readout. */
export function bucketTitle(iso: string, interval: ChartMogulInterval): string {
  if (interval === "month")
    return new Intl.DateTimeFormat("en-US", {
      month: "long",
      year: "numeric",
      timeZone: "UTC",
    }).format(utc(iso));
  const day = new Intl.DateTimeFormat("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
    timeZone: "UTC",
  }).format(utc(iso));
  return interval === "week" ? `Week to ${day}` : day;
}

export function spansYears(dates: string[]): boolean {
  if (dates.length < 2) return false;
  return dates[0]!.slice(0, 4) !== dates[dates.length - 1]!.slice(0, 4);
}

/** "vs Dec 2025" or "vs Nov 15": what a tile's change is measured against. */
export function sinceLabel(
  iso: string | undefined,
  interval: ChartMogulInterval,
  withYear = true,
): string {
  if (!iso) return "";
  const options: Intl.DateTimeFormatOptions = {
    month: "short",
    timeZone: "UTC",
  };
  if (interval !== "month") options.day = "numeric";
  else if (withYear) options.year = "numeric";
  return `vs ${new Intl.DateTimeFormat("en-US", options).format(utc(iso))}`;
}

export interface Delta {
  label: string;
  /** Whether the move is good news; null when there was no move. */
  good: boolean | null;
}

/** The relative change between two readings, read as good when it goes the
 *  way `better` says. */
export function relativeDelta(
  from: number | undefined,
  to: number | undefined,
  better: "up" | "down" = "up",
): Delta | undefined {
  if (from === undefined || to === undefined || !from) return undefined;
  const change = ((to - from) / Math.abs(from)) * 100;
  if (Math.abs(change) < 0.05) return { label: "0%", good: null };
  const label = `${change > 0 ? "+" : "−"}${Math.abs(change).toFixed(1)}%`;
  return { label, good: change > 0 === (better === "up") };
}

/** The change between two rates, in percentage points. */
export function pointDelta(
  from: number | undefined,
  to: number | undefined,
  better: "up" | "down" = "down",
): Delta | undefined {
  if (from === undefined || to === undefined) return undefined;
  const change = to - from;
  if (Math.abs(change) < 0.05) return { label: "0 pts", good: null };
  const label = `${change > 0 ? "+" : "−"}${Math.abs(change).toFixed(1)} pts`;
  return { label, good: change > 0 === (better === "up") };
}

export function relativeTime(iso: string, now = Date.now()): string {
  const then = new Date(iso.includes("T") ? iso : `${iso}T00:00:00Z`).getTime();
  const days = Math.floor((now - then) / 86_400_000);
  if (days <= 0) return "Today";
  if (days === 1) return "Yesterday";
  if (days < 7) return `${days} days ago`;
  return new Intl.DateTimeFormat("en-US", {
    month: "short",
    day: "numeric",
    timeZone: "UTC",
  }).format(new Date(then));
}

/** The month the breakdown covers, "December so far". */
export function monthTitle(iso: string): string {
  return `${new Intl.DateTimeFormat("en-US", {
    month: "long",
    timeZone: "UTC",
  }).format(utc(iso))} so far`;
}

/**
 * The page as text, for the session an Ask opens: every bucket of the range
 * and this month's breakdown in a table each, so the opening turn can answer
 * from what the person was looking at, and knows where to dig with the
 * ChartMogul tools for anything finer.
 */
export function chartmogulSnapshot(summary: ChartMogulSummary): string {
  const money = moneyFormat(summary.account.currency);
  const movementByDate = new Map(summary.movements.map((m) => [m.date, m]));
  const lines: string[] = [
    `ChartMogul · ${summary.account.name} (${summary.account.currency}), ${summary.from} to ${summary.to}, by ${summary.interval}`,
    "",
    "| Period | MRR | ARR | Customers | ARPA | Customer churn | MRR churn | New business | Expansion | Reactivation | Contraction | Churn | Net MRR |",
    "|---|---|---|---|---|---|---|---|---|---|---|---|---|",
  ];
  for (const point of summary.points) {
    const m = movementByDate.get(point.date);
    lines.push(
      `| ${point.date} | ${money.full(point.mrr)} | ${money.full(point.arr)} | ${fmtCount(point.customers)} | ${money.full(point.arpa)} | ${fmtRate(point.customerChurnRate)} | ${fmtRate(point.mrrChurnRate)} | ${m ? money.full(m.newBusiness) : "–"} | ${m ? money.full(m.expansion) : "–"} | ${m ? money.full(m.reactivation) : "–"} | ${m ? money.full(m.contraction) : "–"} | ${m ? money.full(m.churn) : "–"} | ${m ? money.full(m.net) : "–"} |`,
    );
  }
  lines.push(
    "",
    `This month (${summary.month.from} to ${summary.month.to}):`,
    ...summary.month.lines.map(
      (line) =>
        `- ${movementKind(line.type).label}: ${money.full(line.amount)}${line.count === null ? "" : ` from ${line.count} ${line.count === 1 ? "customer" : "customers"}`}`,
    ),
    `- Net MRR change: ${money.full(summary.month.net)}`,
  );
  if (summary.activities.length) {
    lines.push("", "Latest activity:");
    for (const activity of summary.activities.slice(0, 15))
      lines.push(
        `- ${activity.date.slice(0, 10)} ${activity.customerName}: ${movementKind(activity.type).label.toLowerCase()} ${money.signed(activity.amount)}${activity.description ? ` (${activity.description})` : ""}`,
      );
  }
  return lines.join("\n");
}

/** Questions that show what the bar is for, picked to fit what is on screen. */
export function suggestedQuestions(
  summary: ChartMogulSummary | null,
): string[] {
  const latest = summary?.points.at(-1);
  const first = summary?.points[0];
  const grew = latest && first ? latest.mrr >= first.mrr : true;
  return [
    grew ? "What drove MRR growth?" : "Why did MRR drop?",
    "Who churned this month?",
    "Who expanded the most?",
  ];
}

/** The readings of whole periods only. A range always ends today, so its
 *  last bucket is still running, and a rate over a day or two of a month
 *  (churn, most of all) reads as a collapse that has not happened. */
export function completePoints(points: ChartMogulPoint[]): ChartMogulPoint[] {
  return points.length > 1 ? points.slice(0, -1) : points;
}

/** The last reading, the first, and the series for one metric. */
export interface MetricSeries {
  first?: number;
  last?: number;
  /** One row per point, one column: the shape the line chart takes. */
  values: number[][];
}

export function metricSeries(
  points: ChartMogulPoint[],
  pick: (point: ChartMogulPoint) => number,
): MetricSeries {
  return {
    first: points.length ? pick(points[0]!) : undefined,
    last: points.length ? pick(points[points.length - 1]!) : undefined,
    values: points.map((point) => [pick(point)]),
  };
}
