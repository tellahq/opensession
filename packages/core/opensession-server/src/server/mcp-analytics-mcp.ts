/**
 * `opensession-mcp-analytics`: a session's way into the MCP analytics page
 * (Library → MCP analytics). It reads the instance's PostHog project with
 * HogQL, and saves a chart that works out to the page, where anyone can add
 * it to the dashboard everyone sees.
 *
 * Queries run with the instance's PostHog key, which the agent never sees,
 * and HogQL is read-only on PostHog's side. Interactive sessions only:
 * product analytics are company data, and automation input does not get to
 * steer what is read out of them or put on a shared page.
 */

import { z } from "zod";
import {
  CHART_FORMATS,
  CHART_KINDS,
  listSavedCharts,
  runChartQuery,
  saveChart,
  STANDARD_CHARTS,
} from "./mcp-analytics-charts";
import { POSTHOG_KEY_ENV, posthogConfig } from "./mcp-analytics";
import { createSdkMcpServer, tool } from "./inprocess-mcp";

function ok(value: unknown) {
  return {
    content: [{ type: "text" as const, text: JSON.stringify(value, null, 1) }],
  };
}

function fail(error: unknown) {
  return {
    isError: true,
    content: [
      {
        type: "text" as const,
        text: error instanceof Error ? error.message : String(error),
      },
    ],
  };
}

async function run(fn: () => Promise<unknown>) {
  try {
    return ok(await fn());
  } catch (error) {
    return fail(error);
  }
}

let lastKnown = false;

/** Whether sessions should carry the tools: PostHog connected in this
 *  process's environment, or in the env file at the last look. Sync because
 *  the server set is built synchronously; each call refreshes the answer in
 *  the background, as chartmogulToolsAvailable does. */
export function mcpAnalyticsToolsAvailable(): boolean {
  void posthogConfig()
    .then((config) => {
      lastKnown = !!config;
    })
    .catch(() => {});
  return !!process.env[POSTHOG_KEY_ENV]?.trim() || lastKnown;
}

const QUERY_HELP =
  "HogQL (PostHog's SQL). MCP tool calls are the {event} events ($mcp_tool_call); useful properties: $mcp_tool_name, $mcp_is_error ('true'/'false', compare with toString), $mcp_error_type, $mcp_duration_ms, $mcp_client_name, $session_id. Bind {since} for the start of the page's range (timestamp >= toDateTime({since}, 'UTC')) and {bucket} for its bucket in seconds (toStartOfInterval(timestamp, toIntervalSecond({bucket}))), so the chart follows the range picker.";

const RANGE = z
  .enum(["24h", "7d", "30d"])
  .optional()
  .describe("Which range {since} and {bucket} stand for. Default 7d.");

export function createMcpAnalyticsMcpServer(options: {
  sessionId?: string;
  user?: string;
}) {
  return createSdkMcpServer({
    name: "opensession-mcp-analytics",
    version: "1.0.0",
    tools: [
      tool(
        "mcp_analytics_query",
        `Run one read-only HogQL query against the instance's PostHog project and get columns and rows back (at most 500). ${QUERY_HELP}`,
        {
          query: z.string().min(1).describe("One SELECT"),
          range: RANGE,
        },
        ({ query, range }) => run(() => runChartQuery(query, range ?? "7d")),
      ),
      tool(
        "mcp_analytics_list_charts",
        "The charts on the MCP analytics page: the standard ones and those teammates' sessions saved, with their queries. Read it before saving a chart, so you build on one instead of adding a copy.",
        {},
        () =>
          run(async () =>
            [...STANDARD_CHARTS, ...(await listSavedCharts())].map((c) => ({
              id: c.id,
              title: c.title,
              description: c.description,
              kind: c.kind,
              format: c.format,
              standard: c.standard,
              createdBy: c.createdBy,
              query: c.query,
            })),
          ),
      ),
      tool(
        "mcp_analytics_save_chart",
        `Save a chart to the MCP analytics page (Library → MCP analytics → Charts) for the whole team. Its query runs live over whatever range the page shows. kind line: first column the time bucket, every other column a numeric series. kind bar: first column a name, second the value that sizes the bar, more columns shown beside it; order and limit the rows yourself. kind table: rows as they come. Run the query with mcp_analytics_query first. The chart is checked by running it once. People add a chart to the dashboard from the page, so tell them it is there. ${QUERY_HELP}`,
        {
          title: z.string().min(1).max(80).describe("Short, sentence case"),
          description: z
            .string()
            .max(240)
            .optional()
            .describe("One line under the title: what it counts"),
          kind: z.enum(CHART_KINDS),
          format: z
            .enum(CHART_FORMATS)
            .optional()
            .describe(
              "How values read: number (default), percent (0-100) or duration_ms",
            ),
          query: z.string().min(1).describe("One SELECT"),
        },
        (input) =>
          run(async () => {
            const { chart, data } = await saveChart({
              ...input,
              createdBy: options.user ?? null,
              sessionId: options.sessionId ?? null,
            });
            return {
              saved: chart.id,
              title: chart.title,
              page: "/mcp-analytics",
              note: "Saved under Charts on the MCP analytics page. Anyone can add it to the dashboard there.",
              preview: { columns: data.columns, rows: data.rows.slice(0, 10) },
            };
          }),
      ),
    ],
  });
}
