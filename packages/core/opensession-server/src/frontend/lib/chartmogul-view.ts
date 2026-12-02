// What the ChartMogul page (components/ChartMogul.tsx) shows, worked out from
// the summary the server sends: money in the account's currency, period
// labels that fit the range's buckets, the change over the range, and the
// snapshot an Ask session starts from.

import type { DateRangePreset } from "../ui/date-picker";
import type {
  ChartMogulActivityType,
  ChartMogulInterval,
  ChartMogulPoint,
  ChartMogulSummary,
  ChartMogulView,
} from "./api/chartmogul";
import {
  addDays,
  addMonths,
  formatDayRange,
  isIsoDay,
  startOfMonth,
  type IsoDay,
} from "./date-grid";
import { z } from "zod";
import { slot } from "./viz";

// ── Ranges ───────────────────────────────────────────────────────────────

/** ChartMogul keeps nothing older, and the calendar stops here. */
export const CHARTMOGUL_EARLIEST = "2010-01-01";

const startOfQuarter = (day: IsoDay): IsoDay => {
  const month = Number(day.slice(5, 7));
  const first = month - ((month - 1) % 3);
  return `${day.slice(0, 4)}-${String(first).padStart(2, "0")}-01`;
};
const startOfYear = (day: IsoDay): IsoDay => `${day.slice(0, 4)}-01-01`;

/** Whole months back to the first of the month `months - 1` before this
 *  one, so every bar of a monthly chart is a full month but the last. */
const lastMonths =
  (months: number) =>
  (today: IsoDay): [IsoDay, IsoDay] => [
    startOfMonth(addMonths(today, -(months - 1))),
    today,
  ];

/** The spans on the bar's track, short to long. */
export const RANGE_PRESETS: DateRangePreset[] = [
  { label: "30d", days: 30 },
  { label: "90d", days: 90 },
  { label: "12m", range: lastMonths(12) },
  { label: "24m", range: lastMonths(24) },
];

/** The spans the calendar lists beside its months: the ones a calendar
 *  makes you count out. */
export const RANGE_SHORTCUTS: DateRangePreset[] = [
  { label: "This month", range: (today) => [startOfMonth(today), today] },
  {
    label: "Last month",
    range: (today) => {
      const start = startOfMonth(addMonths(startOfMonth(today), -1));
      return [start, addDays(startOfMonth(today), -1)];
    },
  },
  { label: "This quarter", range: (today) => [startOfQuarter(today), today] },
  {
    label: "Last quarter",
    range: (today) => {
      const start = startOfQuarter(addMonths(startOfQuarter(today), -3));
      return [start, addDays(startOfQuarter(today), -1)];
    },
  },
  { label: "Year to date", range: (today) => [startOfYear(today), today] },
  {
    label: "Last year",
    range: (today) => {
      const year = Number(today.slice(0, 4)) - 1;
      return [`${year}-01-01`, `${year}-12-31`];
    },
  },
  { label: "Last 6 months", range: lastMonths(6) },
  { label: "Last 3 years", range: lastMonths(36) },
];

/** The days a dragged stretch of a chart covers. Buckets are dated on
 *  their last day, so the stretch opens the day after the bucket before
 *  the first one picked (or where the range opens) and closes on the last
 *  one picked, never past today. */
export function zoomRange(
  first: IsoDay,
  last: IsoDay,
  summary: Pick<ChartMogulSummary, "from" | "points">,
  today: IsoDay,
): [IsoDay, IsoDay] {
  const dates = summary.points.map((point) => point.date.slice(0, 10));
  const at = dates.indexOf(first.slice(0, 10));
  const before = at > 0 ? dates[at - 1] : undefined;
  const from = before ? addDays(before, 1) : summary.from;
  const end = last.slice(0, 10);
  return [from < summary.from ? summary.from : from, end > today ? today : end];
}

/** Days from `from` to `to`, both included. */
export function spanDays(from: IsoDay, to: IsoDay): number {
  return (
    Math.round(
      (Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) /
        86_400_000,
    ) + 1
  );
}

export const INTERVALS: Array<{
  value: ChartMogulInterval;
  label: string;
  /** The shortest and longest span, in days, it charts well. */
  min: number;
  max: number;
}> = [
  { value: "day", label: "Daily", min: 1, max: 120 },
  { value: "week", label: "Weekly", min: 21, max: 2 * 366 },
  { value: "month", label: "Monthly", min: 59, max: 30 * 366 },
  { value: "quarter", label: "Quarterly", min: 180, max: 30 * 366 },
];

/** The buckets that chart a span well: enough of them to draw a trend, not
 *  so many that a bar is a hairline. Never empty. */
export function intervalsFor(from: IsoDay, to: IsoDay): ChartMogulInterval[] {
  const days = spanDays(from, to);
  const fit = INTERVALS.filter((i) => days >= i.min && days <= i.max);
  return fit.length ? fit.map((i) => i.value) : ["day"];
}

/** The bucket a span opens with: days for a month or so, weeks for a
 *  quarter or so, then months, and quarters past three years. */
export function autoInterval(from: IsoDay, to: IsoDay): ChartMogulInterval {
  const days = spanDays(from, to);
  const pick: ChartMogulInterval =
    days <= 45
      ? "day"
      : days <= 180
        ? "week"
        : days <= 3 * 366
          ? "month"
          : "quarter";
  const fit = intervalsFor(from, to);
  return fit.includes(pick) ? pick : fit[0]!;
}

export function intervalLabel(interval: ChartMogulInterval): string {
  return INTERVALS.find((i) => i.value === interval)?.label ?? interval;
}

/**
 * The view as it is kept between visits. A preset or named span is kept by
 * name, so "12m" opened next month is the twelve months to that day, not the
 * ones it covered when it was picked; a custom span is kept as its days. The
 * interval is kept only when someone picked it.
 */
export interface StoredView {
  preset?: string;
  from?: IsoDay;
  to?: IsoDay;
  interval?: ChartMogulInterval;
}

const isoDaySchema = z.string().refine(isIsoDay);
const storedViewSchema = z.object({
  preset: z.string().optional().catch(undefined),
  from: isoDaySchema.optional().catch(undefined),
  to: isoDaySchema.optional().catch(undefined),
  interval: z
    .enum(["day", "week", "month", "quarter"])
    .optional()
    .catch(undefined),
});

/** A kept view read back from its JSON, keeping only the fields that are
 *  what they say; null for anything that is not a kept view at all. */
export function parseStoredView(json: string): StoredView | null {
  try {
    const parsed = storedViewSchema.safeParse(JSON.parse(json));
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}

/** What to keep for a span: its name if it has one, else its days, and the
 *  interval when someone picked it. */
export function storedViewFor(
  from: IsoDay,
  to: IsoDay,
  today: IsoDay,
  interval?: ChartMogulInterval,
): StoredView {
  const stored: StoredView = {};
  const preset = presetFor(from, to, today);
  if (preset) stored.preset = preset;
  else {
    stored.from = from;
    stored.to = to;
  }
  if (interval) stored.interval = interval;
  return stored;
}

/** The view a stored one gives today, falling back to the last 12 months. */
export function resolveView(
  stored: StoredView | null,
  today: IsoDay,
): ChartMogulView & { pickedInterval: boolean } {
  // Nothing kept, or nothing usable: the last twelve months.
  const name = stored?.preset ?? (stored?.from ? undefined : "12m");
  const named = [...RANGE_PRESETS, ...RANGE_SHORTCUTS].find(
    (p) => p.label === name,
  );
  let [from, to] = named
    ? presetDays(named, today)
    : [stored?.from ?? "", stored?.to ?? ""];
  if (!isIsoDay(from) || !isIsoDay(to) || from > to)
    [from, to] = presetDays(RANGE_PRESETS[2]!, today);
  if (to > today) to = today;
  if (from < CHARTMOGUL_EARLIEST) from = CHARTMOGUL_EARLIEST;
  const picked =
    stored?.interval && intervalsFor(from, to).includes(stored.interval)
      ? stored.interval
      : null;
  return {
    from,
    to,
    interval: picked ?? autoInterval(from, to),
    pickedInterval: picked !== null,
  };
}

/** The two days a preset or named span covers today. */
export function presetDays(
  preset: DateRangePreset,
  today: IsoDay,
): [IsoDay, IsoDay] {
  return preset.range
    ? preset.range(today)
    : [addDays(today, -((preset.days ?? 1) - 1)), today];
}

/** The preset or named span a range is, today, if any. */
export function presetFor(
  from: IsoDay,
  to: IsoDay,
  today: IsoDay,
): string | undefined {
  return [...RANGE_PRESETS, ...RANGE_SHORTCUTS].find((p) => {
    const [start, end] = presetDays(p, today);
    return start === from && end === to;
  })?.label;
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

/** "Q3" for any day in July to September. */
const quarterOf = (iso: string) =>
  `Q${Math.floor((Number(iso.slice(5, 7)) - 1) / 3) + 1}`;

/** An axis label for one bucket. */
export function bucketLabel(
  iso: string,
  interval: ChartMogulInterval,
  spansYears: boolean,
): string {
  if (interval === "quarter")
    return `${quarterOf(iso)}${spansYears ? ` ${iso.slice(2, 4)}` : ""}`;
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
  if (interval === "quarter") return `${quarterOf(iso)} ${iso.slice(0, 4)}`;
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

/** The whole period a rate is read from, under its figure: "November",
 *  "Week to Nov 29", "Q3", with the year only when it is not this one. */
export function periodLabel(
  iso: string,
  interval: ChartMogulInterval,
  today: IsoDay,
): string {
  const year = iso.slice(0, 4) === today.slice(0, 4) ? "" : iso.slice(0, 4);
  const format = (options: Intl.DateTimeFormatOptions) =>
    new Intl.DateTimeFormat("en-US", { ...options, timeZone: "UTC" }).format(
      utc(iso),
    );
  if (interval === "quarter") return `${quarterOf(iso)} ${year}`.trim();
  if (interval === "month")
    return format(
      year ? { month: "long", year: "numeric" } : { month: "long" },
    );
  const day = format(
    year
      ? { month: "short", day: "numeric", year: "numeric" }
      : { month: "short", day: "numeric" },
  );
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
  if (interval === "quarter")
    return `vs ${quarterOf(iso)}${withYear ? ` ${iso.slice(0, 4)}` : ""}`;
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

/** What the breakdown card covers: "December so far" for the month
 *  running now, "March 2026" for a whole one, and the days themselves when
 *  the range cuts a month short. */
export function monthTitle(
  month: { from: string; to: string },
  today: IsoDay,
): string {
  const name = (options: Intl.DateTimeFormatOptions) =>
    new Intl.DateTimeFormat("en-US", { ...options, timeZone: "UTC" }).format(
      utc(month.from),
    );
  const first = month.from === startOfMonth(month.from);
  if (first && month.to === today) return `${name({ month: "long" })} so far`;
  const last = addDays(month.to, 1) === startOfMonth(addMonths(month.from, 1));
  if (first && last)
    return month.from.slice(0, 4) === today.slice(0, 4)
      ? name({ month: "long" })
      : name({ month: "long", year: "numeric" });
  return formatDayRange(month.from, month.to, "en-US");
}

/** Whether the range's last bucket is still short of a whole period:
 *  today's, or a week, month or quarter the range stops inside. Rates over
 *  it are not rates yet. */
export function lastBucketPartial(
  summary: Pick<ChartMogulSummary, "to" | "interval" | "points">,
  today: IsoDay,
): boolean {
  if (summary.to >= today) return true;
  const next = addDays(summary.to, 1);
  if (summary.interval === "month") return next !== startOfMonth(next);
  if (summary.interval === "quarter") return next !== startOfQuarter(next);
  if (summary.interval === "week") {
    // Weeks are dated on their last day: a last bucket closer than a week
    // to the one before it is a week cut short.
    const [before, last] = summary.points.slice(-2).map((p) => p.date);
    return Boolean(before && last && spanDays(before, last) < 8);
  }
  return false;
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
    `Breakdown for ${summary.month.from} to ${summary.month.to}:`,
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
  today: IsoDay = new Date().toISOString().slice(0, 10),
): string[] {
  const latest = summary?.points.at(-1);
  const first = summary?.points[0];
  const grew = latest && first ? latest.mrr >= first.mrr : true;
  // The month the breakdown shows, so the question is about what is on
  // screen: "this month" only while it is the one running.
  const month = summary?.month;
  const when =
    !month || month.to >= today
      ? "this month"
      : `in ${new Intl.DateTimeFormat("en-US", { month: "long", timeZone: "UTC" }).format(utc(month.from))}`;
  return [
    grew ? "What drove MRR growth?" : "Why did MRR drop?",
    `Who churned ${when}?`,
    "Who expanded the most?",
  ];
}

/** The readings of whole periods only. A range that ends today, or inside
 *  a month, ends on a bucket still filling, and a rate over a day or two of
 *  a month (churn, most of all) reads as a collapse that has not happened. */
export function completePoints(
  points: ChartMogulPoint[],
  partial = true,
): ChartMogulPoint[] {
  return partial && points.length > 1 ? points.slice(0, -1) : points;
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
