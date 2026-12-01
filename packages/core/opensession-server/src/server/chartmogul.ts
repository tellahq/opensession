/**
 * ChartMogul: the company's subscription revenue, read from the ChartMogul
 * API for the ChartMogul page in Library and for `opensession-chartmogul`,
 * the tools an Ask session uses to answer questions about it.
 *
 * One key for the whole instance. It lives in the env file next to the other
 * integration secrets (CHARTMOGUL_API_KEY), so everyone signed in to this
 * instance sees the same numbers and nobody needs a ChartMogul seat. The key
 * is read from process.env first and then from the env file, so a key pasted
 * on the page works at once, in this process and in the ones that host
 * session tools, without a restart.
 *
 * Read-only by construction: every request here is a GET. Amounts arrive in
 * cents and leave in the account's currency units.
 */

import { readEnvFileValues } from "./env-file-edit";

export const CHARTMOGUL_KEY_ENV = "CHARTMOGUL_API_KEY";
/** Points the client at a stand-in API (tests, demo instances). */
const CHARTMOGUL_URL_ENV = "CHARTMOGUL_API_URL";
const DEFAULT_API_URL = "https://api.chartmogul.com";
const REQUEST_TIMEOUT_MS = 15_000;

/** The page's old fixed spans. Still read from `?range=` so a tab left
 *  open on an older bundle keeps working. */
export type ChartMogulRange = "30d" | "90d" | "12m" | "24m";
/** The buckets the page charts by. */
export type ChartMogulInterval = "day" | "week" | "month" | "quarter";
/** Every bucket the metrics API takes. */
export type ChartMogulBucket = ChartMogulInterval | "year";

export const CHARTMOGUL_INTERVALS: readonly ChartMogulInterval[] = [
  "day",
  "week",
  "month",
  "quarter",
];

/** What the page is showing: two UTC days, both included, and the bucket. */
export interface ChartMogulView {
  from: string;
  to: string;
  interval: ChartMogulInterval;
}

/** Most buckets one chart draws. Past it a bar is a hairline and ChartMogul
 *  spends seconds on the request, so a finer interval asks for a shorter
 *  span. */
export const CHARTMOGUL_MAX_BUCKETS = 400;
/** The first day the page will ask about: ChartMogul has nothing older. */
export const CHARTMOGUL_EARLIEST = "2010-01-01";

export const CHARTMOGUL_RANGES: Record<
  ChartMogulRange,
  { interval: ChartMogulInterval; days?: number; months?: number }
> = {
  "30d": { interval: "day", days: 30 },
  "90d": { interval: "week", days: 90 },
  "12m": { interval: "month", months: 12 },
  "24m": { interval: "month", months: 24 },
};

export function isChartMogulRange(value: unknown): value is ChartMogulRange {
  return typeof value === "string" && value in CHARTMOGUL_RANGES;
}

export function isChartMogulInterval(
  value: unknown,
): value is ChartMogulInterval {
  return (
    typeof value === "string" &&
    (CHARTMOGUL_INTERVALS as readonly string[]).includes(value)
  );
}

export type ChartMogulActivityType =
  | "new_biz"
  | "expansion"
  | "contraction"
  | "churn"
  | "reactivation";

export interface ChartMogulPoint {
  date: string;
  mrr: number;
  arr: number;
  arpa: number;
  asp: number;
  customers: number;
  customerChurnRate: number;
  mrrChurnRate: number;
  ltv: number;
}

export interface ChartMogulMovement {
  date: string;
  newBusiness: number;
  expansion: number;
  reactivation: number;
  /** Negative or zero. */
  contraction: number;
  /** Negative or zero. */
  churn: number;
  net: number;
}

export interface ChartMogulActivity {
  id: string;
  date: string;
  type: ChartMogulActivityType;
  customerName: string;
  customerUuid: string;
  /** The change in MRR this activity made, in currency units. */
  amount: number;
  description: string;
}

export interface ChartMogulBreakdownLine {
  type: ChartMogulActivityType;
  amount: number;
  /** Activities of this type, or null when the count could not be read
   *  in full (a month with more activities than one summary pages through). */
  count: number | null;
}

export interface ChartMogulSummary {
  account: { name: string; currency: string };
  interval: ChartMogulInterval;
  from: string;
  to: string;
  points: ChartMogulPoint[];
  movements: ChartMogulMovement[];
  /** The calendar month the range ends in, from its first day to the
   *  range's last: "December so far" for a range that ends today. */
  month: {
    from: string;
    to: string;
    lines: ChartMogulBreakdownLine[];
    net: number;
  };
  /** Newest first. */
  activities: ChartMogulActivity[];
  fetchedAt: string;
}

export class ChartMogulError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
    this.name = "ChartMogulError";
  }
}

// ── Key ──────────────────────────────────────────────────────────────────

let keyCache: { at: number; key: string | null } | null = null;
const KEY_CACHE_MS = 15_000;

/** The instance's key, or null when ChartMogul is not connected. The env
 *  file wins over process.env so a key removed on the page is gone at once
 *  (a removal leaves a tombstone, which reads as ""). */
export async function chartmogulApiKey(): Promise<string | null> {
  if (keyCache && Date.now() - keyCache.at < KEY_CACHE_MS) return keyCache.key;
  let key: string | null = null;
  const file = await readEnvFileValues({ includeUnset: true }).catch(
    () => ({}) as Record<string, string>,
  );
  if (CHARTMOGUL_KEY_ENV in file)
    key = file[CHARTMOGUL_KEY_ENV]?.trim() || null;
  else key = process.env[CHARTMOGUL_KEY_ENV]?.trim() || null;
  keyCache = { at: Date.now(), key };
  return key;
}

/** Forget the cached key and summaries, after the key changed. */
export function resetChartMogulCaches(): void {
  keyCache = null;
  summaryCache.clear();
  accountCache = null;
}

// ── HTTP ─────────────────────────────────────────────────────────────────

type Query = Record<string, string | number | undefined>;

function apiUrl(path: string, query: Query = {}): string {
  const base = (process.env[CHARTMOGUL_URL_ENV] || DEFAULT_API_URL).replace(
    /\/$/,
    "",
  );
  const url = new URL(`${base}/v1${path}`);
  for (const [name, value] of Object.entries(query)) {
    if (value !== undefined && value !== "")
      url.searchParams.set(name, String(value));
  }
  return url.toString();
}

/** One GET against the ChartMogul API with `key` (the instance key when
 *  omitted). Errors carry a message fit to show a person. */
export async function chartmogulGet<T>(
  path: string,
  query: Query = {},
  key?: string,
): Promise<T> {
  const apiKey = key ?? (await chartmogulApiKey());
  if (!apiKey) throw new ChartMogulError("ChartMogul is not connected.", 409);
  let res: Response;
  try {
    res = await fetch(apiUrl(path, query), {
      headers: {
        Authorization: `Basic ${Buffer.from(`${apiKey}:`).toString("base64")}`,
        Accept: "application/json",
      },
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });
  } catch (error) {
    const timedOut =
      error instanceof Error &&
      (error.name === "TimeoutError" || error.name === "AbortError");
    throw new ChartMogulError(
      timedOut
        ? "ChartMogul took too long to answer."
        : "Could not reach ChartMogul.",
      502,
    );
  }
  if (res.status === 401 || res.status === 403)
    throw new ChartMogulError("ChartMogul did not accept the API key.", 401);
  if (res.status === 429)
    throw new ChartMogulError(
      "ChartMogul is rate limiting requests. Try again in a minute.",
      429,
    );
  if (!res.ok) {
    const detail = errorDetail(await res.text().catch(() => ""));
    throw new ChartMogulError(
      detail
        ? `ChartMogul could not answer: ${detail}`
        : `ChartMogul answered ${res.status}.`,
      502,
    );
  }
  return (await res.json()) as T;
}

/** The sentence in a ChartMogul error body (`{"message": …}`), not its
 *  JSON, so a failure reads as words on the page. */
export function errorDetail(body: string): string {
  const text = body.trim();
  if (!text) return "";
  try {
    const parsed = JSON.parse(text) as Raw;
    const message = str(parsed.message) || str(parsed.error);
    if (message) return message.endsWith(".") ? message : `${message}.`;
  } catch {
    // Not JSON: fall through to the text itself.
  }
  return text.startsWith("{") || text.startsWith("<") ? "" : text.slice(0, 200);
}

/** Check a key before it is stored: ChartMogul's own ping, then the account
 *  it belongs to, for the page to name. */
export async function verifyChartMogulKey(
  key: string,
): Promise<{ name: string; currency: string }> {
  await chartmogulGet<unknown>("/ping", {}, key);
  return readAccount(key);
}

// ── Shapes ───────────────────────────────────────────────────────────────

const cents = (value: unknown): number =>
  typeof value === "number" && Number.isFinite(value) ? value / 100 : 0;
const num = (value: unknown): number =>
  typeof value === "number" && Number.isFinite(value) ? value : 0;
const str = (value: unknown): string =>
  typeof value === "string" ? value : "";

const ACTIVITY_TYPES: readonly ChartMogulActivityType[] = [
  "new_biz",
  "expansion",
  "contraction",
  "churn",
  "reactivation",
];

function activityType(value: unknown): ChartMogulActivityType | null {
  return ACTIVITY_TYPES.includes(value as ChartMogulActivityType)
    ? (value as ChartMogulActivityType)
    : null;
}

type Raw = Record<string, unknown>;

export function toPoint(entry: Raw): ChartMogulPoint {
  return {
    date: str(entry.date).slice(0, 10),
    mrr: cents(entry.mrr),
    arr: cents(entry.arr),
    arpa: cents(entry.arpa),
    asp: cents(entry.asp),
    customers: num(entry.customers),
    customerChurnRate: num(entry["customer-churn-rate"]),
    mrrChurnRate: num(entry["mrr-churn-rate"]),
    ltv: cents(entry.ltv),
  };
}

/** Contraction and churn always count down, whichever sign the API used. */
export function toMovement(entry: Raw): ChartMogulMovement {
  const newBusiness = Math.abs(cents(entry["mrr-new-business"]));
  const expansion = Math.abs(cents(entry["mrr-expansion"]));
  const reactivation = Math.abs(cents(entry["mrr-reactivation"]));
  const contraction = -Math.abs(cents(entry["mrr-contraction"]));
  const churn = -Math.abs(cents(entry["mrr-churn"]));
  return {
    date: str(entry.date).slice(0, 10),
    newBusiness,
    expansion,
    reactivation,
    contraction,
    churn,
    net: newBusiness + expansion + reactivation + contraction + churn,
  };
}

export function toActivity(entry: Raw): ChartMogulActivity | null {
  const type = activityType(entry.type);
  if (!type) return null;
  const movement = cents(entry["activity-mrr-movement"]);
  return {
    id: str(entry.uuid) || `${str(entry.date)}-${str(entry["customer-uuid"])}`,
    date: str(entry.date),
    type,
    customerName:
      str(entry["customer-name"]) ||
      str(entry["customer-external-id"]) ||
      "Unknown customer",
    customerUuid: str(entry["customer-uuid"]),
    amount:
      type === "churn" || type === "contraction"
        ? -Math.abs(movement)
        : Math.abs(movement),
    description: str(entry.description),
  };
}

// ── Dates ────────────────────────────────────────────────────────────────

const isoDay = (date: Date) => date.toISOString().slice(0, 10);

export function rangeDates(
  range: ChartMogulRange,
  now = new Date(),
): { from: string; to: string } {
  const spec = CHARTMOGUL_RANGES[range];
  const to = isoDay(now);
  if (spec.days) {
    return {
      from: isoDay(new Date(now.getTime() - (spec.days - 1) * 86_400_000)),
      to,
    };
  }
  // Whole months: the first of the month `months - 1` before this one, so
  // the current month is the last bar and every bar is a full month.
  const from = new Date(
    Date.UTC(
      now.getUTCFullYear(),
      now.getUTCMonth() - ((spec.months ?? 12) - 1),
      1,
    ),
  );
  return { from: isoDay(from), to };
}

/** The day after an ISO day. */
export function nextDay(iso: string): string {
  return isoDay(new Date(Date.parse(`${iso}T00:00:00Z`) + 86_400_000));
}

export function monthStart(now = new Date()): string {
  return isoDay(new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1)));
}

const ISO_DAY = /^\d{4}-\d{2}-\d{2}$/;

function isIsoDay(value: string): boolean {
  if (!ISO_DAY.test(value)) return false;
  const time = Date.parse(`${value}T00:00:00Z`);
  return Number.isFinite(time) && isoDay(new Date(time)) === value;
}

/** Days from `from` to `to`, both included. */
export function spanDays(from: string, to: string): number {
  return (
    Math.round(
      (Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) /
        86_400_000,
    ) + 1
  );
}

/** About how many buckets a view draws. */
export function bucketCount(view: ChartMogulView): number {
  const days = spanDays(view.from, view.to);
  const per = { day: 1, week: 7, month: 30.44, quarter: 91.31 }[view.interval];
  return Math.ceil(days / per);
}

/** The page's opening view, the last twelve months by month: what the
 *  status check warms so the first paint is a cache hit. */
export function defaultChartMogulView(now = new Date()): ChartMogulView {
  return { ...rangeDates("12m", now), interval: "month" };
}

/** A view from a request's `from`, `to` and `interval`, or why not. The end
 *  is held to today (ChartMogul has no tomorrow) and the start to
 *  CHARTMOGUL_EARLIEST. The legacy `range` maps to the span it named. */
export function parseChartMogulView(
  params: URLSearchParams,
  now = new Date(),
): ChartMogulView | { error: string } {
  const today = isoDay(now);
  const legacy = params.get("range");
  if (!params.get("from") && legacy) {
    if (!isChartMogulRange(legacy)) return { error: "Unknown range" };
    return {
      ...rangeDates(legacy, now),
      interval: CHARTMOGUL_RANGES[legacy].interval,
    };
  }
  const from = params.get("from") ?? "";
  let to = params.get("to") || today;
  const interval = params.get("interval") || "month";
  if (!isIsoDay(from) || !isIsoDay(to))
    return { error: "Give the range as two days, YYYY-MM-DD." };
  if (!isChartMogulInterval(interval)) return { error: "Unknown interval" };
  if (to > today) to = today;
  const start = from < CHARTMOGUL_EARLIEST ? CHARTMOGUL_EARLIEST : from;
  if (start > to) return { error: "The range starts after it ends." };
  const view = { from: start, to, interval };
  if (bucketCount(view) > CHARTMOGUL_MAX_BUCKETS)
    return {
      error: `That is too many ${interval}s to chart. Pick a longer interval.`,
    };
  return view;
}

// ── Reads ────────────────────────────────────────────────────────────────

let accountCache: {
  at: number;
  value: { name: string; currency: string };
} | null = null;

async function readAccount(
  key?: string,
): Promise<{ name: string; currency: string }> {
  if (!key && accountCache && Date.now() - accountCache.at < 3_600_000)
    return accountCache.value;
  const raw = await chartmogulGet<Raw>("/account", {}, key);
  const value = {
    name: str(raw.name) || "ChartMogul",
    currency: str(raw.currency) || "USD",
  };
  if (!key) accountCache = { at: Date.now(), value };
  return value;
}

/** Activities between two days, both included, newest first, paging up to
 *  `limit`. Says whether it saw them all.
 *
 *  ChartMogul's activities `end-date` is exclusive (and must be after
 *  `start-date`), unlike the metrics endpoints: asking up to today drops
 *  everything from today, and asking for one day is refused. So the day
 *  after `to` is what is sent. */
export async function listActivities(options: {
  from?: string;
  to?: string;
  type?: ChartMogulActivityType;
  limit: number;
}): Promise<{ activities: ChartMogulActivity[]; complete: boolean }> {
  const activities: ChartMogulActivity[] = [];
  let cursor: string | undefined;
  const perPage = Math.min(200, options.limit);
  for (let page = 0; page < 10; page++) {
    const raw = await chartmogulGet<Raw>("/activities", {
      "start-date": options.from,
      "end-date": options.to && nextDay(options.to),
      type: options.type,
      order: "-date",
      // Both spellings: ChartMogul moved list endpoints to `per_page` with
      // cursors and still documents `per-page` here.
      per_page: perPage,
      "per-page": perPage,
      cursor,
    });
    const entries = Array.isArray(raw.entries) ? (raw.entries as Raw[]) : [];
    for (const entry of entries) {
      const activity = toActivity(entry);
      if (activity) activities.push(activity);
    }
    const more = raw.has_more === true && typeof raw.cursor === "string";
    if (!more) return { activities, complete: true };
    if (activities.length >= options.limit)
      return {
        activities: activities.slice(0, options.limit),
        complete: false,
      };
    cursor = raw.cursor as string;
  }
  return { activities, complete: false };
}

export async function readMetrics(
  from: string,
  to: string,
  interval: ChartMogulBucket,
): Promise<ChartMogulPoint[]> {
  const raw = await chartmogulGet<Raw>("/metrics/all", {
    "start-date": from,
    "end-date": to,
    interval,
  });
  const entries = Array.isArray(raw.entries) ? (raw.entries as Raw[]) : [];
  return entries.map(toPoint);
}

export async function readMovements(
  from: string,
  to: string,
  interval: ChartMogulBucket,
): Promise<ChartMogulMovement[]> {
  const raw = await chartmogulGet<Raw>("/metrics/mrr", {
    "start-date": from,
    "end-date": to,
    interval,
  });
  const entries = Array.isArray(raw.entries) ? (raw.entries as Raw[]) : [];
  return entries.map(toMovement);
}

const MONTH_ACTIVITY_LIMIT = 1000;

/** This month's MRR movements by kind, with how many activities made each. */
export function monthBreakdown(
  movement: ChartMogulMovement | undefined,
  activities: ChartMogulActivity[],
  complete: boolean,
): ChartMogulSummary["month"]["lines"] {
  const counts = new Map<ChartMogulActivityType, number>();
  for (const activity of activities)
    counts.set(activity.type, (counts.get(activity.type) ?? 0) + 1);
  const amount: Record<ChartMogulActivityType, number> = {
    new_biz: movement?.newBusiness ?? 0,
    expansion: movement?.expansion ?? 0,
    contraction: movement?.contraction ?? 0,
    churn: movement?.churn ?? 0,
    reactivation: movement?.reactivation ?? 0,
  };
  return ACTIVITY_TYPES.map((type) => ({
    type,
    amount: amount[type],
    count: complete ? (counts.get(type) ?? 0) : null,
  }));
}

async function buildSummary(
  view: ChartMogulView,
  now = new Date(),
): Promise<ChartMogulSummary> {
  const { from, to, interval } = view;
  // The breakdown is the month the range ends in, never reaching back
  // before the range itself.
  const endMonth = monthStart(new Date(`${to}T00:00:00Z`));
  const monthFrom = endMonth < from ? from : endMonth;
  // The activity lists only add counts and names to the charts, so a
  // failure there leaves the charts standing rather than blanking the page.
  const activitiesOrNone = (
    read: Promise<{ activities: ChartMogulActivity[]; complete: boolean }>,
  ) =>
    read.catch((error: unknown) => {
      console.warn(`[chartmogul] activities read failed: ${String(error)}`);
      return { activities: [] as ChartMogulActivity[], complete: false };
    });
  const [account, points, movements, monthMovements, month, recent] =
    await Promise.all([
      readAccount(),
      readMetrics(from, to, interval),
      readMovements(from, to, interval),
      readMovements(monthFrom, to, "month"),
      activitiesOrNone(
        listActivities({ from: monthFrom, to, limit: MONTH_ACTIVITY_LIMIT }),
      ),
      activitiesOrNone(listActivities({ from, to, limit: 30 })),
    ]);
  const monthMovement = monthMovements.at(-1);
  return {
    account,
    interval,
    from,
    to,
    points,
    movements,
    month: {
      from: monthFrom,
      to,
      lines: monthBreakdown(monthMovement, month.activities, month.complete),
      net: monthMovement?.net ?? 0,
    },
    activities: recent.activities,
    fetchedAt: now.toISOString(),
  };
}

// Served fresh for five minutes, then stale while one refresh runs. Revenue
// numbers move daily at most, and every teammate opening the page shares the
// same few requests instead of each spending ChartMogul's rate limit.
const FRESH_MS = 5 * 60_000;
const STALE_MS = 6 * 3_600_000;
// Keyed by the view, and capped: a custom range is one entry per span
// anyone picked, and the oldest are the least likely to be asked again.
const CACHE_LIMIT = 48;
const summaryCache = new Map<
  string,
  { at: number; summary: ChartMogulSummary }
>();
const inflight = new Map<string, Promise<ChartMogulSummary>>();

const viewKey = (view: ChartMogulView) =>
  `${view.from}|${view.to}|${view.interval}`;

function refresh(view: ChartMogulView): Promise<ChartMogulSummary> {
  const key = viewKey(view);
  const running = inflight.get(key);
  if (running) return running;
  const next = buildSummary(view)
    .then((summary) => {
      summaryCache.delete(key);
      summaryCache.set(key, { at: Date.now(), summary });
      while (summaryCache.size > CACHE_LIMIT) {
        const oldest = summaryCache.keys().next().value;
        if (oldest === undefined) break;
        summaryCache.delete(oldest);
      }
      return summary;
    })
    .finally(() => inflight.delete(key));
  inflight.set(key, next);
  return next;
}

export async function getChartMogulSummary(
  view: ChartMogulView,
  options: { force?: boolean } = {},
): Promise<ChartMogulSummary> {
  const cached = summaryCache.get(viewKey(view));
  const age = cached ? Date.now() - cached.at : Infinity;
  if (!options.force && cached && age < FRESH_MS) return cached.summary;
  if (!options.force && cached && age < STALE_MS) {
    refresh(view).catch((error) =>
      console.warn(`[chartmogul] refresh failed: ${String(error)}`),
    );
    return cached.summary;
  }
  return refresh(view);
}
