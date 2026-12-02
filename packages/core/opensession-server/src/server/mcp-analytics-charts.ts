/**
 * Charts on the MCP analytics page (Library → MCP analytics): the standard
 * ones every instance gets, and the ones teammates' sessions make with
 * `opensession-mcp-analytics` (mcp-analytics-mcp.ts). Every chart is a HogQL
 * query and how to draw its result; anyone can add one to the page's
 * dashboard, which is the same for everyone.
 *
 * Saved charts are one JSON file each under `mcp-analytics/charts/`, so a
 * session creating one (in whichever process hosts its tools) never races a
 * teammate pinning another. The dashboard's list is `mcp-analytics/
 * dashboard.json`, written by the gateway only (the page's routes), behind
 * one queue. All of it is async I/O.
 *
 * Queries bind `{event}` ($mcp_tool_call), `{since}` (the start of the
 * page's range) and `{bucket}` (the range's bucket in seconds), so a chart
 * follows the range picker.
 */

import { randomUUIDv7 } from "bun";
import { mkdir, readdir, readFile, rm } from "node:fs/promises";
import { join } from "node:path";
import { statePath } from "./paths";
import { writeJsonAtomicAsync } from "./shared/atomic-write";
import {
  MCP_ANALYTICS_RANGES,
  MCP_EVENT,
  McpAnalyticsError,
  hogqlTable,
  posthogConfig,
  rangeStart,
  sinceValue,
  type McpAnalyticsRange,
} from "./mcp-analytics";

/** line: the first column is the time, every other column a series.
 *  bar: the first column names a row, the second sizes its bar, any others
 *  are shown beside it. table: the rows as they come. */
export const CHART_KINDS = ["line", "bar", "table"] as const;
export type ChartKind = (typeof CHART_KINDS)[number];
/** How the values read: counts, percentages (0-100) or milliseconds. */
export const CHART_FORMATS = ["number", "percent", "duration_ms"] as const;
export type ChartFormat = (typeof CHART_FORMATS)[number];

export interface McpChart {
  id: string;
  title: string;
  description: string;
  kind: ChartKind;
  format: ChartFormat;
  query: string;
  /** Standard charts ship with the page and cannot be deleted. */
  standard: boolean;
  createdBy: string | null;
  createdAt: string | null;
  /** The session that made it, for a teammate who wants to see how. */
  sessionId: string | null;
}

/** A result cell as the page draws it: numbers stay numbers, nothing is
 *  null, and everything else (dates, arrays, booleans) is text. */
export type McpChartCell = string | number | null;

export function toCell(value: unknown): McpChartCell {
  if (value === null || value === undefined) return null;
  if (typeof value === "number") return Number.isFinite(value) ? value : null;
  if (typeof value === "string") return value;
  if (typeof value === "object") return JSON.stringify(value);
  return String(value);
}

export interface McpChartData {
  columns: string[];
  rows: McpChartCell[][];
  /** Rows past MAX_ROWS were left out. */
  truncated: boolean;
  fetchedAt: string;
}

export const MAX_ROWS = 500;
const MAX_QUERY = 8_000;
const MAX_TITLE = 80;
const MAX_DESCRIPTION = 240;
const MAX_CHARTS = 200;

const IN_RANGE = "event = {event} and timestamp >= toDateTime({since}, 'UTC')";
const SESSION = "toString(properties.$session_id)";
const IS_ERROR = "toString(properties.$mcp_is_error) = 'true'";

const standard = (
  chart: Omit<
    McpChart,
    "standard" | "createdBy" | "createdAt" | "sessionId" | "description"
  > & { description: string },
): McpChart => ({
  ...chart,
  standard: true,
  createdBy: null,
  createdAt: null,
  sessionId: null,
});

/** The charts every instance starts with, on the dashboard by default. */
export const STANDARD_CHARTS: readonly McpChart[] = [
  standard({
    id: "std-sessions",
    title: "Sessions",
    description: "Sessions per bucket, and those with a failed call",
    kind: "line",
    format: "number",
    query: `select toStartOfInterval(timestamp, toIntervalSecond({bucket})) as at,
  uniqExact(${SESSION}) as sessions,
  uniqExactIf(${SESSION}, ${IS_ERROR}) as failing
from events where ${IN_RANGE} and notEmpty(${SESSION})
group by at order by at`,
  }),
  standard({
    id: "std-clients",
    title: "Clients",
    description: "Sessions by the MCP client that opened them",
    kind: "bar",
    format: "number",
    query: `select coalesce(nullIf(toString(properties.$mcp_client_name), ''), 'Unknown') as client,
  uniqExact(${SESSION}) as sessions, count() as calls
from events where ${IN_RANGE}
group by client order by sessions desc limit 10`,
  }),
  standard({
    id: "std-latency",
    title: "Slowest tools",
    description: "95th percentile call time, tools with 20 calls or more",
    kind: "bar",
    format: "duration_ms",
    query: `select toString(properties.$mcp_tool_name) as tool,
  round(quantile(0.95)(toFloat(properties.$mcp_duration_ms))) as p95, count() as calls
from events where ${IN_RANGE} and isNotNull(properties.$mcp_duration_ms)
group by tool having calls >= 20 order by p95 desc limit 10`,
  }),
  standard({
    id: "std-errors",
    title: "Errors by type",
    description: "Failed calls by error type",
    kind: "bar",
    format: "number",
    query: `select coalesce(nullIf(toString(properties.$mcp_error_type), ''), 'Unknown') as error,
  count() as errors, uniqExact(toString(properties.$mcp_tool_name)) as tools
from events where ${IN_RANGE} and ${IS_ERROR}
group by error order by errors desc limit 10`,
  }),
];

const STANDARD_IDS = STANDARD_CHARTS.map((chart) => chart.id);

// ── Store ───────────────────────────────────────────────────────────────

const dir = () => statePath("mcp-analytics");
const chartsDir = () => join(dir(), "charts");
const dashboardFile = () => join(dir(), "dashboard.json");

const ID_RE = /^(std-[a-z]+|chart-[0-9a-f-]{36})$/;
export const isChartId = (value: unknown): value is string =>
  typeof value === "string" && ID_RE.test(value);

function readChart(raw: unknown): McpChart | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown>;
  if (!isChartId(r.id) || typeof r.query !== "string") return null;
  return {
    id: r.id,
    title: typeof r.title === "string" ? r.title : "Untitled chart",
    description: typeof r.description === "string" ? r.description : "",
    kind: CHART_KINDS.includes(r.kind as ChartKind)
      ? (r.kind as ChartKind)
      : "table",
    format: CHART_FORMATS.includes(r.format as ChartFormat)
      ? (r.format as ChartFormat)
      : "number",
    query: r.query,
    standard: false,
    createdBy: typeof r.createdBy === "string" ? r.createdBy : null,
    createdAt: typeof r.createdAt === "string" ? r.createdAt : null,
    sessionId: typeof r.sessionId === "string" ? r.sessionId : null,
  };
}

/** Saved charts, newest first. */
export async function listSavedCharts(): Promise<McpChart[]> {
  let names: string[];
  try {
    names = await readdir(chartsDir());
  } catch {
    return [];
  }
  const files = names
    .filter((name) => /^chart-[0-9a-f-]{36}\.json$/.test(name))
    .sort()
    .reverse()
    .slice(0, MAX_CHARTS);
  const charts = await Promise.all(
    files.map((name) =>
      readFile(join(chartsDir(), name), "utf8")
        .then((text) => readChart(JSON.parse(text)))
        .catch(() => null),
    ),
  );
  return charts.filter((chart): chart is McpChart => !!chart);
}

export async function getChart(id: string): Promise<McpChart | null> {
  const builtin = STANDARD_CHARTS.find((chart) => chart.id === id);
  if (builtin) return builtin;
  if (!isChartId(id)) return null;
  try {
    return readChart(
      JSON.parse(await readFile(join(chartsDir(), `${id}.json`), "utf8")),
    );
  } catch {
    return null;
  }
}

/** The dashboard's charts in order. Absent until someone changes it: then
 *  the standard charts. */
export async function readDashboard(): Promise<string[]> {
  try {
    const raw = JSON.parse(await readFile(dashboardFile(), "utf8")) as {
      ids?: unknown;
    };
    if (Array.isArray(raw.ids)) return raw.ids.filter(isChartId);
  } catch {
    // Missing or unreadable: the default.
  }
  return [...STANDARD_IDS];
}

let dashboardQueue: Promise<unknown> = Promise.resolve();

/** Add a chart to the dashboard (at its end) or take it off. One write at a
 *  time, each reading the list the last one left. */
export function setPinned(id: string, pinned: boolean): Promise<string[]> {
  const next = dashboardQueue.then(async () => {
    const ids = (await readDashboard()).filter((other) => other !== id);
    if (pinned) ids.push(id);
    await mkdir(dir(), { recursive: true });
    await writeJsonAtomicAsync(dashboardFile(), { ids });
    return ids;
  });
  dashboardQueue = next.catch(() => {});
  return next;
}

/** Delete a saved chart, and take it off the dashboard. */
export async function deleteChart(id: string): Promise<boolean> {
  if (!id.startsWith("chart-") || !isChartId(id)) return false;
  const existed = !!(await getChart(id));
  await rm(join(chartsDir(), `${id}.json`), { force: true });
  await setPinned(id, false);
  return existed;
}

export interface NewChart {
  title: string;
  description?: string;
  kind: ChartKind;
  format?: ChartFormat;
  query: string;
  createdBy?: string | null;
  sessionId?: string | null;
}

export function validateNewChart(input: NewChart): string | null {
  if (!input.title.trim()) return "Give the chart a title.";
  if (input.title.length > MAX_TITLE)
    return `Keep the title under ${MAX_TITLE} characters.`;
  if ((input.description ?? "").length > MAX_DESCRIPTION)
    return `Keep the description under ${MAX_DESCRIPTION} characters.`;
  if (!input.query.trim()) return "The chart needs a query.";
  if (input.query.length > MAX_QUERY) return "The query is too long.";
  if (!/^\s*(select|with)\b/i.test(input.query))
    return "The query must be one SELECT.";
  return null;
}

/** Check the chart's query runs and its result suits the kind, then keep
 *  it. Returns the chart and its first result. */
export async function saveChart(
  input: NewChart,
): Promise<{ chart: McpChart; data: McpChartData }> {
  const invalid = validateNewChart(input);
  if (invalid) throw new McpAnalyticsError(invalid, 400);
  const chart: McpChart = {
    id: `chart-${randomUUIDv7()}`,
    title: input.title.trim(),
    description: (input.description ?? "").trim(),
    kind: input.kind,
    format: input.format ?? "number",
    query: input.query.trim(),
    standard: false,
    createdBy: input.createdBy ?? null,
    createdAt: new Date().toISOString(),
    sessionId: input.sessionId ?? null,
  };
  const data = await runChartQuery(chart.query, "7d");
  const shape = shapeProblem(chart.kind, data);
  if (shape) throw new McpAnalyticsError(shape, 400);
  await mkdir(chartsDir(), { recursive: true });
  await writeJsonAtomicAsync(join(chartsDir(), `${chart.id}.json`), chart);
  return { chart, data };
}

/** Why a result cannot be drawn as `kind`, or null when it can. */
export function shapeProblem(
  kind: ChartKind,
  data: { columns: string[]; rows: unknown[][] },
): string | null {
  if (kind === "table") return data.columns.length ? null : "No columns.";
  if (data.columns.length < 2)
    return `A ${kind} chart needs at least two columns: ${kind === "line" ? "the time, then one or more values" : "a name, then a value"}.`;
  const numeric = (column: number) =>
    data.rows.every(
      (row) => row[column] === null || Number.isFinite(Number(row[column])),
    );
  if (kind === "line") {
    for (let c = 1; c < data.columns.length; c++)
      if (!numeric(c))
        return `Column ${data.columns[c]} is not a number; every column after the time must be.`;
    return null;
  }
  return numeric(1)
    ? null
    : `Column ${data.columns[1]} is not a number; a bar chart's second column sizes the bar.`;
}

// ── Queries ─────────────────────────────────────────────────────────────

/** Run a chart's query over one range of the page. */
export async function runChartQuery(
  query: string,
  range: McpAnalyticsRange,
): Promise<McpChartData> {
  const config = await posthogConfig();
  if (!config) throw new McpAnalyticsError("PostHog is not connected.", 409);
  const { bucket } = MCP_ANALYTICS_RANGES[range];
  const result = await hogqlTable(config, query, {
    event: MCP_EVENT,
    since: sinceValue(rangeStart(range)),
    bucket: bucket === "hour" ? 3_600 : 86_400,
  });
  return {
    columns: result.columns,
    rows: result.rows
      .slice(0, MAX_ROWS)
      .map((row) => (Array.isArray(row) ? row.map(toCell) : [])),
    truncated: result.rows.length > MAX_ROWS,
    fetchedAt: new Date().toISOString(),
  };
}

// Fresh for five minutes, as the summary is.
const FRESH_MS = 5 * 60_000;
const CACHE_LIMIT = 200;
const dataCache = new Map<string, { at: number; data: McpChartData }>();
const inflight = new Map<string, Promise<McpChartData>>();

export async function getChartData(
  chart: McpChart,
  range: McpAnalyticsRange,
  options: { force?: boolean } = {},
): Promise<McpChartData> {
  // Keyed by the query as well, so an edited chart never serves old rows.
  const key = `${chart.id}|${range}|${chart.query}`;
  const cached = dataCache.get(key);
  if (!options.force && cached && Date.now() - cached.at < FRESH_MS)
    return cached.data;
  const running = inflight.get(key);
  if (running) return running;
  const next = runChartQuery(chart.query, range)
    .then((data) => {
      dataCache.delete(key);
      dataCache.set(key, { at: Date.now(), data });
      while (dataCache.size > CACHE_LIMIT) {
        const oldest = dataCache.keys().next().value;
        if (oldest === undefined) break;
        dataCache.delete(oldest);
      }
      return data;
    })
    .finally(() => inflight.delete(key));
  inflight.set(key, next);
  return next;
}

export function resetChartCaches(): void {
  dataCache.clear();
  inflight.clear();
}
