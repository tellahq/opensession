// ── ChartMogul (Library → ChartMogul; server: src/server/chartmogul.ts) ─────

import { request } from "./request";

export type ChartMogulInterval = "day" | "week" | "month" | "quarter";

/** What the page asks for: two UTC days, both included, and the bucket. */
export interface ChartMogulView {
  from: string;
  to: string;
  interval: ChartMogulInterval;
}
export type ChartMogulActivityType =
  | "new_biz"
  | "expansion"
  | "contraction"
  | "churn"
  | "reactivation";

export interface ChartMogulAccount {
  name: string;
  currency: string;
}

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
  contraction: number;
  churn: number;
  net: number;
}

export interface ChartMogulActivity {
  id: string;
  date: string;
  type: ChartMogulActivityType;
  customerName: string;
  customerUuid: string;
  amount: number;
  description: string;
}

export interface ChartMogulSummary {
  account: ChartMogulAccount;
  interval: ChartMogulInterval;
  from: string;
  to: string;
  points: ChartMogulPoint[];
  movements: ChartMogulMovement[];
  month: {
    from: string;
    to: string;
    lines: Array<{
      type: ChartMogulActivityType;
      amount: number;
      count: number | null;
    }>;
    net: number;
  };
  activities: ChartMogulActivity[];
  fetchedAt: string;
}

export interface ChartMogulStatus {
  connected: boolean;
  account?: ChartMogulAccount;
  /** Set when a stored key stopped working. */
  error?: string;
}

export async function fetchChartMogulStatus(): Promise<ChartMogulStatus> {
  return request<ChartMogulStatus>("/chartmogul/status", {
    label: "Failed to load ChartMogul",
  });
}

export async function fetchChartMogulSummary(
  view: ChartMogulView,
  options: { refresh?: boolean } = {},
): Promise<ChartMogulSummary> {
  const params = new URLSearchParams({
    from: view.from,
    to: view.to,
    interval: view.interval,
  });
  if (options.refresh) params.set("refresh", "1");
  return request<ChartMogulSummary>(`/chartmogul/summary?${params}`, {
    label: "Failed to load ChartMogul",
  });
}

export async function connectChartMogul(
  apiKey: string,
): Promise<ChartMogulStatus> {
  return request<ChartMogulStatus>("/chartmogul/connect", {
    method: "POST",
    body: { apiKey },
    label: "Could not connect ChartMogul",
  });
}

export async function disconnectChartMogul(): Promise<ChartMogulStatus> {
  return request<ChartMogulStatus>("/chartmogul/disconnect", {
    method: "POST",
    label: "Could not disconnect ChartMogul",
  });
}
