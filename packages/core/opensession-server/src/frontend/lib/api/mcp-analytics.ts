// ── MCP analytics (Library → MCP analytics; server: src/server/mcp-analytics.ts)

import { request } from "./request";

export type McpAnalyticsRange = "24h" | "7d" | "30d";

export interface McpToolStat {
  tool: string;
  calls: number;
  errors: number;
  sessions: number;
}

export interface McpBucket {
  at: string;
  calls: number;
  errors: number;
}

export interface McpJourney {
  steps: string[];
  lastError: boolean;
  anyError: boolean;
  sessions: number;
}

export interface McpAnalyticsProject {
  id: string;
  name: string;
  /** The project in PostHog's app. */
  url: string;
}

export interface McpAnalyticsSummary {
  range: McpAnalyticsRange;
  bucket: "hour" | "day";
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
  project: McpAnalyticsProject;
  fetchedAt: string;
}

export interface McpAnalyticsStatus {
  connected: boolean;
  project?: McpAnalyticsProject;
  /** Set when a stored key stopped working. */
  error?: string;
}

export async function fetchMcpAnalyticsStatus(): Promise<McpAnalyticsStatus> {
  return request<McpAnalyticsStatus>("/mcp-analytics/status", {
    label: "Failed to load MCP analytics",
  });
}

export async function fetchMcpAnalyticsSummary(
  range: McpAnalyticsRange,
  tool: string | null,
  options: { refresh?: boolean } = {},
): Promise<McpAnalyticsSummary> {
  const params = new URLSearchParams({ range });
  if (tool) params.set("tool", tool);
  if (options.refresh) params.set("refresh", "1");
  return request<McpAnalyticsSummary>(`/mcp-analytics/summary?${params}`, {
    label: "Failed to load MCP analytics",
  });
}

export async function connectMcpAnalytics(body: {
  apiKey: string;
  projectId: string;
  region: "us" | "eu";
}): Promise<McpAnalyticsStatus> {
  return request<McpAnalyticsStatus>("/mcp-analytics/connect", {
    method: "POST",
    body,
    label: "Could not connect PostHog",
  });
}

export async function disconnectMcpAnalytics(): Promise<McpAnalyticsStatus> {
  return request<McpAnalyticsStatus>("/mcp-analytics/disconnect", {
    method: "POST",
    label: "Could not disconnect PostHog",
  });
}
