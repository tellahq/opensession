// ── ChartMogul (Library → ChartMogul; server: src/server/chartmogul.ts) ─────

import { request } from "./request";

export type ChartMogulRange = "30d" | "90d" | "12m" | "24m";
export type ChartMogulInterval = "day" | "week" | "month";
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
  range: ChartMogulRange;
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
  range: ChartMogulRange,
  options: { refresh?: boolean } = {},
): Promise<ChartMogulSummary> {
  return request<ChartMogulSummary>(
    `/chartmogul/summary?range=${range}${options.refresh ? "&refresh=1" : ""}`,
    { label: "Failed to load ChartMogul" },
  );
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
