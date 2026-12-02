/**
 * MCP analytics routes: the MCP analytics page in Library
 * (src/server/mcp-analytics.ts).
 *
 *   GET  /api/mcp-analytics/status      connected, and the PostHog project
 *   GET  /api/mcp-analytics/summary     the page's numbers (?range=24h|7d|30d&tool=)
 *   POST /api/mcp-analytics/connect     check a pasted key and project, then keep them
 *   POST /api/mcp-analytics/disconnect  forget them
 *   GET  /api/mcp-analytics/charts      every chart, and the dashboard's order
 *   GET  /api/mcp-analytics/charts/:id/data?range=  a chart's rows
 *   POST /api/mcp-analytics/charts/:id/pin  {pinned} add to the dashboard or take off
 *   DELETE /api/mcp-analytics/charts/:id    delete a saved chart
 *
 * The key is the instance's, kept in the env file like every integration
 * secret, and never returned in any form. The global web-auth gate is the
 * authorization, as for ChartMogul: any signed-in teammate can connect it.
 */

import { audit } from "../audit";
import {
  POSTHOG_HOST_ENV,
  POSTHOG_KEY_ENV,
  POSTHOG_PROJECT_ENV,
  POSTHOG_REGIONS,
  McpAnalyticsError,
  getMcpAnalyticsSummary,
  isMcpAnalyticsRange,
  isToolName,
  posthogConfig,
  resetMcpAnalyticsCaches,
  verifyPostHogConfig,
} from "../mcp-analytics";
import {
  deleteChart,
  getChart,
  getChartData,
  listSavedCharts,
  readDashboard,
  resetChartCaches,
  setPinned,
  STANDARD_CHARTS,
} from "../mcp-analytics-charts";
import type { RouteContext } from "./context";

const CHART_PATH =
  /^\/api\/mcp-analytics\/charts\/([a-z0-9-]+)(\/data|\/pin)?$/;

function errorResponse(error: unknown): Response {
  if (error instanceof McpAnalyticsError) {
    return Response.json({ error: error.message }, { status: error.status });
  }
  console.error(`[mcp-analytics] ${String(error)}`);
  return Response.json(
    { error: "Could not load MCP analytics." },
    { status: 500 },
  );
}

async function writeConfig(
  edits: Record<string, string>,
): Promise<Response | null> {
  const { applyEnvFileEdits, EnvFileWriteError } =
    await import("../env-file-edit");
  try {
    await applyEnvFileEdits(edits);
  } catch (error) {
    if (error instanceof EnvFileWriteError)
      return Response.json({ error: error.message }, { status: 500 });
    throw error;
  }
  for (const [name, value] of Object.entries(edits)) {
    if (value) process.env[name] = value;
    else delete process.env[name];
  }
  resetMcpAnalyticsCaches();
  resetChartCaches();
  return null;
}

export async function handleMcpAnalyticsRoutes(
  ctx: RouteContext,
): Promise<Response | undefined> {
  const { req, url, path } = ctx;
  if (!path.startsWith("/api/mcp-analytics/")) return undefined;

  if (path === "/api/mcp-analytics/status" && req.method === "GET") {
    const config = await posthogConfig();
    if (!config) return Response.json({ connected: false });
    try {
      const summary = await getMcpAnalyticsSummary("7d", null);
      return Response.json({ connected: true, project: summary.project });
    } catch (error) {
      if (error instanceof McpAnalyticsError && error.status === 401)
        return Response.json({ connected: true, error: error.message });
      return Response.json({ connected: true });
    }
  }

  if (path === "/api/mcp-analytics/summary" && req.method === "GET") {
    const range = url.searchParams.get("range") || "7d";
    if (!isMcpAnalyticsRange(range))
      return Response.json({ error: "Unknown range" }, { status: 400 });
    const tool = url.searchParams.get("tool") || null;
    if (tool !== null && !isToolName(tool))
      return Response.json({ error: "Unknown tool" }, { status: 400 });
    try {
      return Response.json(
        await getMcpAnalyticsSummary(range, tool, {
          force: url.searchParams.get("refresh") === "1",
        }),
      );
    } catch (error) {
      return errorResponse(error);
    }
  }

  if (path === "/api/mcp-analytics/charts" && req.method === "GET") {
    const [saved, dashboard] = await Promise.all([
      listSavedCharts(),
      readDashboard(),
    ]);
    return Response.json({ charts: [...STANDARD_CHARTS, ...saved], dashboard });
  }

  const chartRoute = CHART_PATH.exec(path);
  if (chartRoute) {
    const [, id, action] = chartRoute;
    const chart = await getChart(id!);
    if (!chart)
      return Response.json({ error: "No such chart" }, { status: 404 });
    if (action === "/data" && req.method === "GET") {
      const range = url.searchParams.get("range") || "7d";
      if (!isMcpAnalyticsRange(range))
        return Response.json({ error: "Unknown range" }, { status: 400 });
      try {
        return Response.json(
          await getChartData(chart, range, {
            force: url.searchParams.get("refresh") === "1",
          }),
        );
      } catch (error) {
        return errorResponse(error);
      }
    }
    if (ctx.authUser?.automation)
      return Response.json(
        { error: "Automations cannot change the dashboard" },
        { status: 403 },
      );
    if (action === "/pin" && req.method === "POST") {
      const body = (await req.json().catch(() => null)) as {
        pinned?: unknown;
      } | null;
      const dashboard = await setPinned(chart.id, body?.pinned !== false);
      return Response.json({ dashboard });
    }
    if (!action && req.method === "DELETE") {
      if (chart.standard)
        return Response.json(
          { error: "Standard charts can only leave the dashboard" },
          { status: 400 },
        );
      await deleteChart(chart.id);
      audit({
        kind: "mcp_analytics_chart_delete",
        by: ctx.authUser?.login || null,
        chart: chart.title,
      });
      return Response.json({ dashboard: await readDashboard() });
    }
    return undefined;
  }

  if (ctx.authUser?.automation)
    return Response.json(
      { error: "Automations cannot change the PostHog key" },
      { status: 403 },
    );

  if (path === "/api/mcp-analytics/connect" && req.method === "POST") {
    const body = (await req.json().catch(() => null)) as {
      apiKey?: unknown;
      projectId?: unknown;
      region?: unknown;
    } | null;
    const key = typeof body?.apiKey === "string" ? body.apiKey.trim() : "";
    const projectId =
      typeof body?.projectId === "string" || typeof body?.projectId === "number"
        ? String(body.projectId).trim()
        : "";
    const region = body?.region === "eu" ? "eu" : "us";
    if (!key || key.length > 512 || /\s/.test(key))
      return Response.json({ error: "Paste an API key" }, { status: 400 });
    if (!/^\d{1,20}$/.test(projectId))
      return Response.json(
        { error: "Enter the project ID, a number" },
        { status: 400 },
      );
    // A self-hosted PostHog, set as POSTHOG_API_HOST by an operator, keeps
    // its host; otherwise the region picks PostHog Cloud's.
    const configured = process.env[POSTHOG_HOST_ENV]
      ?.trim()
      .replace(/\/+$/, "");
    const cloud: string[] = Object.values(POSTHOG_REGIONS);
    const host =
      configured && !cloud.includes(configured)
        ? configured
        : POSTHOG_REGIONS[region];
    let verified: Awaited<ReturnType<typeof verifyPostHogConfig>>;
    try {
      verified = await verifyPostHogConfig({ key, projectId, host });
    } catch (error) {
      return errorResponse(error);
    }
    const { withConfigMutationLock } = await import("../config-mutation");
    return withConfigMutationLock(async () => {
      const failed = await writeConfig({
        [POSTHOG_KEY_ENV]: key,
        [POSTHOG_PROJECT_ENV]: projectId,
        [POSTHOG_HOST_ENV]: host,
      });
      if (failed) return failed;
      audit({
        kind: "mcp_analytics_connect",
        by: ctx.authUser?.login || null,
        project: verified.project.name,
      });
      return Response.json({
        connected: true,
        project: verified.project,
        recentCalls: verified.recentCalls,
      });
    });
  }

  if (path === "/api/mcp-analytics/disconnect" && req.method === "POST") {
    const { withConfigMutationLock } = await import("../config-mutation");
    return withConfigMutationLock(async () => {
      const failed = await writeConfig({
        [POSTHOG_KEY_ENV]: "",
        [POSTHOG_PROJECT_ENV]: "",
      });
      if (failed) return failed;
      audit({
        kind: "mcp_analytics_disconnect",
        by: ctx.authUser?.login || null,
      });
      return Response.json({ connected: false });
    });
  }

  return undefined;
}
