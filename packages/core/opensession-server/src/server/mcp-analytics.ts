/**
 * MCP analytics: how agents use an MCP server, read from the `$mcp_tool_call`
 * events PostHog's MCP analytics SDK records, for the MCP analytics page in
 * Library. Tool usage, errors, and session journeys: the order agents call
 * tools in, and where sessions end or fail.
 *
 * One PostHog personal API key for the whole instance, kept in the env file
 * like the other integration secrets (POSTHOG_PERSONAL_API_KEY, with
 * POSTHOG_PROJECT_ID and POSTHOG_API_HOST), so everyone signed in sees the
 * same page. Read from the env file first and then process.env, so a key
 * pasted on the page works at once without a restart.
 *
 * Read-only: every request is a HogQL query, which PostHog runs read-only.
 */

import { readEnvFileValues } from "./env-file-edit";

export const POSTHOG_KEY_ENV = "POSTHOG_PERSONAL_API_KEY";
export const POSTHOG_PROJECT_ENV = "POSTHOG_PROJECT_ID";
export const POSTHOG_HOST_ENV = "POSTHOG_API_HOST";
export const POSTHOG_REGIONS = {
  us: "https://us.posthog.com",
  eu: "https://eu.posthog.com",
} as const;
export type PostHogRegion = keyof typeof POSTHOG_REGIONS;
const REQUEST_TIMEOUT_MS = 30_000;
export const MCP_EVENT = "$mcp_tool_call";
const EVENT = MCP_EVENT;

/** The columns of the journey chart after Init: this many tool calls, then
 *  the outcome. */
export const JOURNEY_STEPS = 4;

export type McpAnalyticsRange = "24h" | "7d" | "30d";
/** Whole buckets, the current one included: "7d" is today and the six
 *  days before it, so every bar on the chart is a full calendar day. */
export const MCP_ANALYTICS_RANGES: Record<
  McpAnalyticsRange,
  { count: number; bucket: "hour" | "day" }
> = {
  "24h": { count: 24, bucket: "hour" },
  "7d": { count: 7, bucket: "day" },
  "30d": { count: 30, bucket: "day" },
};

const BUCKET_MS = { hour: 3_600_000, day: 86_400_000 } as const;

/** A start time as HogQL's toDateTime reads it: "YYYY-MM-DD HH:MM:SS". */
export function sinceValue(start: number): string {
  return new Date(start).toISOString().slice(0, 19).replace("T", " ");
}

/** The first bucket's start, UTC, in epoch ms. */
export function rangeStart(range: McpAnalyticsRange, now = new Date()): number {
  const { count, bucket } = MCP_ANALYTICS_RANGES[range];
  const step = BUCKET_MS[bucket];
  return Math.floor(now.getTime() / step) * step - (count - 1) * step;
}

export function isMcpAnalyticsRange(
  value: unknown,
): value is McpAnalyticsRange {
  return typeof value === "string" && value in MCP_ANALYTICS_RANGES;
}

/** A tool name as MCP allows it, and nothing a query could trip on. */
export function isToolName(value: unknown): value is string {
  return typeof value === "string" && /^[A-Za-z0-9_.:/-]{1,128}$/.test(value);
}

export interface McpToolStat {
  tool: string;
  calls: number;
  errors: number;
  sessions: number;
}

export interface McpBucket {
  /** ISO time of the bucket's start, UTC. */
  at: string;
  calls: number;
  errors: number;
}

/** Sessions that share their first calls and outcome. */
export interface McpJourney {
  /** The first JOURNEY_STEPS tool names, in order; shorter when the session
   *  made fewer calls. */
  steps: string[];
  /** The session's last call failed. */
  lastError: boolean;
  /** Any call in the session failed. */
  anyError: boolean;
  sessions: number;
}

export interface McpAnalyticsSummary {
  range: McpAnalyticsRange;
  bucket: "hour" | "day";
  /** Journeys are of sessions that called this tool, when set. */
  tool: string | null;
  totals: {
    calls: number;
    errors: number;
    sessions: number;
    errorSessions: number;
  };
  tools: McpToolStat[];
  buckets: McpBucket[];
  journeys: McpJourney[];
  project: PostHogProject;
  fetchedAt: string;
}

export class McpAnalyticsError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
    this.name = "McpAnalyticsError";
  }
}

// ── Config ────────────────────────────────────────────────────────────────

export interface PostHogConfig {
  key: string;
  projectId: string;
  host: string;
}

let configCache: { at: number; config: PostHogConfig | null } | null = null;
const CONFIG_CACHE_MS = 15_000;

/** The instance's PostHog connection, or null when it has none. The env file
 *  wins over process.env so a key removed on the page is gone at once (a
 *  removal leaves a tombstone, which reads as ""). */
export async function posthogConfig(): Promise<PostHogConfig | null> {
  if (configCache && Date.now() - configCache.at < CONFIG_CACHE_MS)
    return configCache.config;
  const file = await readEnvFileValues({ includeUnset: true }).catch(
    () => ({}) as Record<string, string>,
  );
  const read = (name: string) =>
    (name in file ? file[name] : process.env[name])?.trim() || "";
  const key = read(POSTHOG_KEY_ENV);
  const projectId = read(POSTHOG_PROJECT_ENV);
  const host = (read(POSTHOG_HOST_ENV) || POSTHOG_REGIONS.us).replace(
    /\/+$/,
    "",
  );
  const config = key && projectId ? { key, projectId, host } : null;
  configCache = { at: Date.now(), config };
  return config;
}

/** Forget the cached connection and summaries, after either changed. */
export function resetMcpAnalyticsCaches(): void {
  configCache = null;
  summaryCache.clear();
  inflight.clear();
}

// ── PostHog ───────────────────────────────────────────────────────────────

type Raw = Record<string, unknown>;

/** The readable part of a PostHog error body. */
export function errorDetail(body: string): string {
  try {
    const parsed = JSON.parse(body) as Raw;
    const detail = parsed.detail ?? parsed.error ?? parsed.message;
    if (typeof detail === "string" && detail) return detail.slice(0, 300);
  } catch {
    // Not JSON: fall through to the raw text.
  }
  return body.trim().slice(0, 300);
}

async function posthogFetch(
  config: PostHogConfig,
  path: string,
  init: RequestInit = {},
): Promise<unknown> {
  let res: Response;
  try {
    res = await fetch(`${config.host}${path}`, {
      ...init,
      headers: {
        Authorization: `Bearer ${config.key}`,
        "Content-Type": "application/json",
        ...init.headers,
      },
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });
  } catch (error) {
    throw new McpAnalyticsError(
      `Could not reach PostHog: ${String(error)}`,
      502,
    );
  }
  const body = await res.text();
  if (res.status === 401 || res.status === 403)
    throw new McpAnalyticsError(
      `PostHog refused the key: ${errorDetail(body) || res.statusText}`,
      401,
    );
  if (res.status === 404)
    throw new McpAnalyticsError(
      "PostHog has no project with that ID for this key.",
      404,
    );
  if (!res.ok)
    throw new McpAnalyticsError(
      `PostHog answered ${res.status}: ${errorDetail(body) || res.statusText}`,
      502,
    );
  try {
    return JSON.parse(body);
  } catch {
    throw new McpAnalyticsError("PostHog sent an unreadable answer.", 502);
  }
}

/** One HogQL query's column names and rows. Values bind through PostHog's
 *  placeholders, never into the text. */
export async function hogqlTable(
  config: PostHogConfig,
  query: string,
  values: Record<string, string | number> = {},
): Promise<{ columns: string[]; rows: unknown[][] }> {
  const data = (await posthogFetch(
    config,
    `/api/projects/${encodeURIComponent(config.projectId)}/query/`,
    {
      method: "POST",
      body: JSON.stringify({
        query: { kind: "HogQLQuery", query, values },
        name: "opensession-mcp-analytics",
      }),
    },
  )) as Raw;
  if (typeof data.error === "string" && data.error)
    throw new McpAnalyticsError(`PostHog query failed: ${data.error}`, 400);
  return {
    columns: Array.isArray(data.columns) ? data.columns.map(String) : [],
    rows: Array.isArray(data.results) ? (data.results as unknown[][]) : [],
  };
}

/** Rows of one HogQL query. */
export async function hogql(
  config: PostHogConfig,
  query: string,
  values: Record<string, string | number> = {},
): Promise<unknown[][]> {
  return (await hogqlTable(config, query, values)).rows;
}

export interface PostHogProject {
  id: string;
  name: string;
  /** The project in PostHog's app. */
  url: string;
}

async function readProject(config: PostHogConfig): Promise<PostHogProject> {
  const data = (await posthogFetch(
    config,
    `/api/projects/${encodeURIComponent(config.projectId)}/`,
  )) as Raw;
  const id = String(data.id ?? config.projectId);
  return {
    id,
    name: typeof data.name === "string" ? data.name : config.projectId,
    url: `${config.host}/project/${encodeURIComponent(id)}`,
  };
}

/** Check a pasted connection before keeping it: the project resolves and a
 *  query runs. Returns the project and how many tool calls it holds. */
export async function verifyPostHogConfig(
  config: PostHogConfig,
): Promise<{ project: PostHogProject; recentCalls: number }> {
  const project = await readProject(config);
  const rows = await hogql(
    config,
    `select count() from events where event = {event} and timestamp > now() - interval 30 day`,
    { event: EVENT },
  );
  return { project, recentCalls: num(rows[0]?.[0]) };
}

// ── Summary ───────────────────────────────────────────────────────────────

const num = (value: unknown) => {
  const n = typeof value === "number" ? value : Number(value);
  return Number.isFinite(n) ? n : 0;
};
const truthy = (value: unknown) =>
  value === true || value === 1 || value === "1" || value === "true";

// The pieces every query shares: one range of tool calls.
const IS_ERROR = `toString(properties.$mcp_is_error) = 'true'`;
const TOOL = `toString(properties.$mcp_tool_name)`;
const SESSION = `toString(properties.$session_id)`;
const IN_RANGE = `event = {event} and timestamp >= toDateTime({since}, 'UTC')`;

export function toToolStat(row: unknown[]): McpToolStat | null {
  const tool = typeof row[0] === "string" ? row[0] : "";
  if (!tool) return null;
  return {
    tool,
    calls: num(row[1]),
    errors: num(row[2]),
    sessions: num(row[3]),
  };
}

export function toJourney(row: unknown[]): McpJourney | null {
  if (!Array.isArray(row[0])) return null;
  const steps = (row[0] as unknown[]).filter(
    (step): step is string => typeof step === "string" && !!step,
  );
  if (!steps.length) return null;
  return {
    steps: steps.slice(0, JOURNEY_STEPS),
    lastError: truthy(row[1]),
    anyError: truthy(row[2]),
    sessions: num(row[3]),
  };
}

/** PostHog prints times without a zone; they are UTC. */
export function toIso(value: unknown): string {
  const text = String(value ?? "");
  if (!text) return "";
  const withT = text.includes("T") ? text : text.replace(" ", "T");
  const iso = /[zZ]|[+-]\d\d:?\d\d$/.test(withT) ? withT : `${withT}Z`;
  const date = new Date(iso);
  return Number.isNaN(date.getTime()) ? "" : date.toISOString();
}

async function buildSummary(
  config: PostHogConfig,
  range: McpAnalyticsRange,
  tool: string | null,
): Promise<McpAnalyticsSummary> {
  const { bucket } = MCP_ANALYTICS_RANGES[range];
  const start = rangeStart(range);
  const since = sinceValue(start);
  const values = { event: EVENT, since, tool: tool ?? "" };
  const bucketExpr =
    bucket === "hour" ? "toStartOfHour(timestamp)" : "toStartOfDay(timestamp)";
  // A session's calls in order; its first steps and how it ended, grouped so
  // the answer is one row per distinct journey rather than per session.
  const journeyQuery = `
    select steps, last_error, any_error, count() as sessions from (
      select
        ${SESSION} as sid,
        arraySort(x -> x.1, groupArray(tuple(timestamp, ${TOOL}, ${IS_ERROR}))) as calls,
        arraySlice(arrayMap(x -> x.2, calls), 1, ${JOURNEY_STEPS}) as steps,
        calls[-1].3 as last_error,
        arrayExists(x -> x.3, calls) as any_error
      from events
      where ${IN_RANGE} and notEmpty(${SESSION})
      group by sid
      ${tool ? "having has(arrayMap(x -> x.2, calls), {tool})" : ""}
    )
    group by steps, last_error, any_error
    order by sessions desc
    limit 3000`;
  const [project, totals, tools, buckets, journeys] = await Promise.all([
    readProject(config),
    hogql(
      config,
      `select count(), countIf(${IS_ERROR}),
        uniqExactIf(${SESSION}, notEmpty(${SESSION})),
        uniqExactIf(${SESSION}, notEmpty(${SESSION}) and ${IS_ERROR})
      from events where ${IN_RANGE}`,
      values,
    ),
    hogql(
      config,
      `select ${TOOL} as tool, count() as calls, countIf(${IS_ERROR}),
        uniqExactIf(${SESSION}, notEmpty(${SESSION}))
      from events where ${IN_RANGE}
      group by tool order by calls desc limit 200`,
      values,
    ),
    hogql(
      config,
      `select ${bucketExpr} as at, count(), countIf(${IS_ERROR})
      from events where ${IN_RANGE}
      group by at order by at`,
      values,
    ),
    hogql(config, journeyQuery, values),
  ]);
  const total = totals[0] ?? [];
  return {
    range,
    bucket,
    tool,
    totals: {
      calls: num(total[0]),
      errors: num(total[1]),
      sessions: num(total[2]),
      errorSessions: num(total[3]),
    },
    tools: tools.map(toToolStat).filter((t): t is McpToolStat => !!t),
    buckets: fillBuckets(
      buckets.map((row) => ({
        at: toIso(row[0]),
        calls: num(row[1]),
        errors: num(row[2]),
      })),
      range,
      start,
    ),
    journeys: journeys.map(toJourney).filter((j): j is McpJourney => !!j),
    project,
    fetchedAt: new Date().toISOString(),
  };
}

/** Every bucket in the range, quiet ones as zero, so the chart's gaps are
 *  real time rather than missing bars. */
export function fillBuckets(
  rows: McpBucket[],
  range: McpAnalyticsRange,
  start: number,
): McpBucket[] {
  const { count, bucket } = MCP_ANALYTICS_RANGES[range];
  const step = BUCKET_MS[bucket];
  const byTime = new Map(
    rows.filter((r) => r.at).map((r) => [new Date(r.at).getTime(), r]),
  );
  const out: McpBucket[] = [];
  for (let i = 0; i < count; i++) {
    const at = start + i * step;
    const row = byTime.get(at);
    out.push({
      at: new Date(at).toISOString(),
      calls: row?.calls ?? 0,
      errors: row?.errors ?? 0,
    });
  }
  return out;
}

// Fresh for five minutes, then stale while one refresh runs: teammates
// opening the page share the same few queries.
const FRESH_MS = 5 * 60_000;
const STALE_MS = 3_600_000;
const CACHE_LIMIT = 48;
const summaryCache = new Map<
  string,
  { at: number; summary: McpAnalyticsSummary }
>();
const inflight = new Map<string, Promise<McpAnalyticsSummary>>();

function refresh(
  config: PostHogConfig,
  range: McpAnalyticsRange,
  tool: string | null,
): Promise<McpAnalyticsSummary> {
  const key = `${range}|${tool ?? ""}`;
  const running = inflight.get(key);
  if (running) return running;
  const next = buildSummary(config, range, tool)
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

export async function getMcpAnalyticsSummary(
  range: McpAnalyticsRange,
  tool: string | null,
  options: { force?: boolean } = {},
): Promise<McpAnalyticsSummary> {
  const config = await posthogConfig();
  if (!config) throw new McpAnalyticsError("PostHog is not connected.", 409);
  const cached = summaryCache.get(`${range}|${tool ?? ""}`);
  const age = cached ? Date.now() - cached.at : Infinity;
  if (!options.force && cached && age < FRESH_MS) return cached.summary;
  if (!options.force && cached && age < STALE_MS) {
    refresh(config, range, tool).catch((error) =>
      console.warn(`[mcp-analytics] refresh failed: ${String(error)}`),
    );
    return cached.summary;
  }
  return refresh(config, range, tool);
}
