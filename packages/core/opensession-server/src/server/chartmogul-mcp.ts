/**
 * `opensession-chartmogul`: read-only ChartMogul tools for a session, so a
 * question asked from the ChartMogul page (or anywhere) is answered from the
 * company's live subscription numbers rather than from a pasted snapshot.
 *
 * Every tool is a GET through src/server/chartmogul.ts with the instance's
 * key, which the agent never sees. Amounts come back in the account's
 * currency units, not ChartMogul's cents. Interactive sessions only: revenue
 * and customer names are company data, and automation input does not get to
 * steer what is read out of them.
 */

import { z } from "zod";
import {
  CHARTMOGUL_KEY_ENV,
  chartmogulApiKey,
  chartmogulGet,
  listActivities,
  readMetrics,
  readMovements,
  type ChartMogulActivityType,
} from "./chartmogul";
import { createSdkMcpServer, tool } from "./inprocess-mcp";

const DAY_RE = /^\d{4}-\d{2}-\d{2}$/;
const day = z.string().regex(DAY_RE, "YYYY-MM-DD");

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

type Raw = Record<string, unknown>;

const cents = (value: unknown) =>
  typeof value === "number" && Number.isFinite(value) ? value / 100 : value;

/** A customer as the agent needs it: money in currency units, no noise. */
function customer(raw: Raw) {
  return {
    uuid: raw.uuid,
    name: raw.name,
    email: raw.email,
    company: raw.company,
    country: raw.country,
    status: raw.status,
    customerSince: raw["customer-since"],
    mrr: cents(raw.mrr),
    arr: cents(raw.arr),
    currency: raw.currency,
    billingSystemType: raw["billing-system-type"],
    chartmogulUrl: raw["chartmogul-url"],
  };
}

let lastKnown = false;

/**
 * Whether sessions should carry the tools: a key in this process's
 * environment, or one the env file held at the last look. Sync because the
 * server set is built synchronously; each call refreshes the answer in the
 * background, so a key connected on the page reaches new sessions within
 * seconds in every process, without a restart.
 */
export function chartmogulToolsAvailable(): boolean {
  void chartmogulApiKey()
    .then((key) => {
      lastKnown = !!key;
    })
    .catch(() => {});
  return !!process.env[CHARTMOGUL_KEY_ENV]?.trim() || lastKnown;
}

const ACTIVITY_TYPE = z.enum([
  "new_biz",
  "expansion",
  "contraction",
  "churn",
  "reactivation",
]);

export function createChartMogulMcpServer() {
  return createSdkMcpServer({
    name: "opensession-chartmogul",
    version: "1.0.0",
    tools: [
      tool(
        "chartmogul_metrics",
        "The company's subscription metrics from ChartMogul for a date range: MRR, ARR, ARPA, ASP, customer count, customer and MRR churn rates (percent) and LTV per interval, plus MRR movements (new business, expansion, reactivation, contraction, churn, net). Amounts are in the account's currency units.",
        {
          start_date: day.describe("First day, YYYY-MM-DD"),
          end_date: day.describe("Last day, YYYY-MM-DD"),
          interval: z
            .enum(["day", "week", "month", "quarter", "year"])
            .optional()
            .describe("Bucket size. Default month."),
        },
        ({ start_date, end_date, interval }) =>
          run(async () => {
            const bucket = interval ?? "month";
            const [account, points, movements] = await Promise.all([
              chartmogulGet<Raw>("/account"),
              readMetrics(start_date, end_date, bucket),
              readMovements(start_date, end_date, bucket),
            ]);
            return {
              account: { name: account.name, currency: account.currency },
              metrics: points,
              movements,
            };
          }),
      ),
      tool(
        "chartmogul_activities",
        "Customer-level MRR movements from ChartMogul, newest first: who started, expanded, contracted, churned or came back, with the MRR change and a description. Use it for questions like who churned this month or what the biggest expansions were.",
        {
          start_date: day.optional().describe("First day, YYYY-MM-DD"),
          end_date: day.optional().describe("Last day, YYYY-MM-DD"),
          type: ACTIVITY_TYPE.optional().describe("Only this kind"),
          limit: z
            .number()
            .int()
            .min(1)
            .max(1000)
            .optional()
            .describe("Most activities to return. Default 200."),
        },
        ({ start_date, end_date, type, limit }) =>
          run(async () => {
            const { activities, complete } = await listActivities({
              from: start_date,
              to: end_date,
              type: type as ChartMogulActivityType | undefined,
              limit: limit ?? 200,
            });
            return { activities, complete };
          }),
      ),
      tool(
        "chartmogul_customers",
        "Find ChartMogul customers: by email, or a page of customers filtered by status (Active, Cancelled, Lead, Unpaid, New Lead, Working Lead, Qualified Lead, Past Due). Returns name, company, status, MRR, ARR and the customer's uuid for chartmogul_customer.",
        {
          email: z.string().optional().describe("Exact email to look up"),
          status: z.string().optional().describe("Customer status filter"),
          cursor: z
            .string()
            .optional()
            .describe("The cursor a previous page returned"),
        },
        ({ email, status, cursor }) =>
          run(async () => {
            const raw = email
              ? await chartmogulGet<Raw>("/customers/search", { email })
              : await chartmogulGet<Raw>("/customers", {
                  status,
                  cursor,
                  per_page: 100,
                });
            const entries = Array.isArray(raw.entries)
              ? (raw.entries as Raw[])
              : [];
            return {
              customers: entries.map(customer),
              hasMore: raw.has_more === true,
              cursor: raw.cursor,
            };
          }),
      ),
      tool(
        "chartmogul_customer",
        "One ChartMogul customer in full: profile, MRR, ARR, status and their own MRR movement history.",
        { uuid: z.string().min(1).describe("Customer uuid (cus_…)") },
        ({ uuid }) =>
          run(async () => {
            const id = encodeURIComponent(uuid);
            const [raw, history] = await Promise.all([
              chartmogulGet<Raw>(`/customers/${id}`),
              chartmogulGet<Raw>(`/customers/${id}/activities`, {
                per_page: 100,
              }),
            ]);
            const entries = Array.isArray(history.entries)
              ? (history.entries as Raw[])
              : [];
            return {
              customer: customer(raw),
              activities: entries.map((entry) => ({
                date: entry.date,
                type: entry.type,
                description: entry.description,
                mrrMovement: cents(entry["activity-mrr-movement"]),
                mrr: cents(entry["activity-mrr"]),
              })),
            };
          }),
      ),
      tool(
        "chartmogul_plans",
        "The plans ChartMogul knows, with their billing interval.",
        {},
        () =>
          run(async () => {
            const raw = await chartmogulGet<Raw>("/plans", { per_page: 200 });
            const entries = Array.isArray(raw.plans)
              ? (raw.plans as Raw[])
              : Array.isArray(raw.entries)
                ? (raw.entries as Raw[])
                : [];
            return entries.map((plan) => ({
              uuid: plan.uuid,
              name: plan.name,
              intervalCount: plan.interval_count,
              intervalUnit: plan.interval_unit,
              externalId: plan.external_id,
            }));
          }),
      ),
    ],
  });
}
