import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  CHARTMOGUL_KEY_ENV,
  chartmogulApiKey,
  chartmogulGet,
  errorDetail,
  getChartMogulSummary,
  listActivities,
  monthBreakdown,
  nextDay,
  parseChartMogulView,
  rangeDates,
  resetChartMogulCaches,
  toActivity,
  toMovement,
  toPoint,
} from "./chartmogul";

const VIEW = {
  from: "2026-01-01",
  to: "2026-12-14",
  interval: "month",
} as const;

const saved = {
  key: process.env[CHARTMOGUL_KEY_ENV],
  url: process.env.CHARTMOGUL_API_URL,
  envFile: process.env.OPENSESSION_ENV_FILE,
};
let dir = "";
let server: ReturnType<typeof Bun.serve> | null = null;
const seen: string[] = [];

beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), "chartmogul-test-"));
  process.env.OPENSESSION_ENV_FILE = join(dir, ".opensession.env");
  delete process.env[CHARTMOGUL_KEY_ENV];
  seen.length = 0;
  resetChartMogulCaches();
});

afterEach(async () => {
  server?.stop(true);
  server = null;
  await rm(dir, { recursive: true, force: true });
  for (const [name, value] of [
    [CHARTMOGUL_KEY_ENV, saved.key],
    ["CHARTMOGUL_API_URL", saved.url],
    ["OPENSESSION_ENV_FILE", saved.envFile],
  ] as const) {
    if (value === undefined) delete process.env[name];
    else process.env[name] = value;
  }
  resetChartMogulCaches();
});

/** A stand-in API answering from `routes`, checking the key it is sent. */
function serve(routes: Record<string, unknown>, key = "cm_test") {
  server = Bun.serve({
    port: 0,
    fetch(req) {
      const url = new URL(req.url);
      seen.push(`${url.pathname}${url.search}`);
      const auth = req.headers.get("authorization") ?? "";
      if (auth !== `Basic ${btoa(`${key}:`)}`)
        return Response.json({ message: "no" }, { status: 401 });
      const body = routes[url.pathname];
      return body === undefined
        ? Response.json({ message: "missing" }, { status: 404 })
        : Response.json(body);
    },
  });
  process.env.CHARTMOGUL_API_URL = `http://127.0.0.1:${server.port}`;
}

describe("shapes", () => {
  test("metrics arrive in cents and leave in currency units", () => {
    expect(
      toPoint({
        date: "2026-11-30",
        mrr: 34_749_700,
        arr: 416_996_400,
        arpa: 35_200,
        asp: 380_000,
        customers: 987,
        "customer-churn-rate": 2.4,
        "mrr-churn-rate": 1.1,
        ltv: 1_466_600,
      }),
    ).toEqual({
      date: "2026-11-30",
      mrr: 347_497,
      arr: 4_169_964,
      arpa: 352,
      asp: 3_800,
      customers: 987,
      customerChurnRate: 2.4,
      mrrChurnRate: 1.1,
      ltv: 14_666,
    });
  });

  test("contraction and churn count down whatever sign they arrive with", () => {
    const positive = toMovement({
      date: "2026-11-30",
      "mrr-new-business": 46_600,
      "mrr-expansion": 23_500,
      "mrr-reactivation": 7_380,
      "mrr-contraction": 9_680,
      "mrr-churn": 27_100,
    });
    const negative = toMovement({
      date: "2026-11-30",
      "mrr-new-business": 46_600,
      "mrr-expansion": 23_500,
      "mrr-reactivation": 7_380,
      "mrr-contraction": -9_680,
      "mrr-churn": -27_100,
    });
    expect(positive).toEqual(negative);
    expect(positive.contraction).toBe(-96.8);
    expect(positive.churn).toBe(-271);
    expect(positive.net).toBeCloseTo(407, 6);
  });

  test("an activity names its customer and signs its amount by kind", () => {
    expect(
      toActivity({
        uuid: "act_1",
        date: "2026-12-01T09:00:00",
        type: "churn",
        "activity-mrr-movement": 12_400,
        "customer-name": "Acme",
        "customer-uuid": "cus_1",
        description: "cancelled",
      }),
    ).toEqual({
      id: "act_1",
      date: "2026-12-01T09:00:00",
      type: "churn",
      customerName: "Acme",
      customerUuid: "cus_1",
      amount: -124,
      description: "cancelled",
    });
    expect(toActivity({ type: "something_new" })).toBeNull();
  });

  test("month ranges are whole months ending with this one", () => {
    const now = new Date("2026-12-14T10:00:00Z");
    expect(rangeDates("12m", now)).toEqual({
      from: "2026-01-01",
      to: "2026-12-14",
    });
    expect(rangeDates("24m", now).from).toBe("2025-01-01");
    expect(rangeDates("30d", now)).toEqual({
      from: "2026-11-15",
      to: "2026-12-14",
    });
  });

  test("the month breakdown counts customers only when it saw them all", () => {
    const movement = toMovement({
      date: "2026-12-14",
      "mrr-new-business": 10_000,
      "mrr-churn": -5_000,
    });
    const activities = [
      toActivity({ type: "new_biz", "activity-mrr-movement": 6_000 })!,
      toActivity({ type: "new_biz", "activity-mrr-movement": 4_000 })!,
      toActivity({ type: "churn", "activity-mrr-movement": -5_000 })!,
    ];
    const complete = monthBreakdown(movement, activities, true);
    expect(complete.find((line) => line.type === "new_biz")).toEqual({
      type: "new_biz",
      amount: 100,
      count: 2,
    });
    expect(complete.find((line) => line.type === "expansion")?.count).toBe(0);
    expect(
      monthBreakdown(movement, activities, false).every(
        (line) => line.count === null,
      ),
    ).toBe(true);
  });
});

describe("views", () => {
  const now = new Date("2026-12-14T10:00:00Z");
  const view = (query: string) =>
    parseChartMogulView(new URLSearchParams(query), now);

  test("any two days and a bucket, held to what ChartMogul has", () => {
    expect(view("from=2026-03-01&to=2026-03-31&interval=day")).toEqual({
      from: "2026-03-01",
      to: "2026-03-31",
      interval: "day",
    });
    expect(view("from=2026-12-01&to=2027-02-01&interval=week")).toEqual({
      from: "2026-12-01",
      to: "2026-12-14",
      interval: "week",
    });
    expect(
      view("from=2001-01-01&to=2026-12-14&interval=quarter"),
    ).toMatchObject({ from: "2010-01-01" });
  });

  test("a range that cannot be charted says why", () => {
    expect(view("from=2026-12-10&to=2026-12-01")).toEqual({
      error: "The range starts after it ends.",
    });
    expect(view("from=2026-02-30&to=2026-03-01")).toMatchObject({
      error: expect.stringContaining("YYYY-MM-DD"),
    });
    expect(view("from=2026-01-01&interval=hour")).toEqual({
      error: "Unknown interval",
    });
    expect(view("from=2020-01-01&to=2026-12-14&interval=day")).toMatchObject({
      error: expect.stringContaining("longer interval"),
    });
  });

  test("a tab on an older bundle still asks by range", () => {
    expect(view("range=30d")).toEqual({
      from: "2026-11-15",
      to: "2026-12-14",
      interval: "day",
    });
  });
});

describe("errors", () => {
  test("a ChartMogul error reads as its sentence, not its JSON", () => {
    expect(
      errorDetail(
        '{"param":"start-date","message":"start-date should be less than end-date","code":400}',
      ),
    ).toBe("start-date should be less than end-date.");
    expect(errorDetail("Bad gateway")).toBe("Bad gateway");
    expect(errorDetail("<html>oops</html>")).toBe("");
    expect(errorDetail("")).toBe("");
  });
});

describe("key", () => {
  test("a key saved to the env file works without a restart", async () => {
    expect(await chartmogulApiKey()).toBeNull();
    await writeFile(
      process.env.OPENSESSION_ENV_FILE!,
      `${CHARTMOGUL_KEY_ENV}=cm_saved\n`,
    );
    resetChartMogulCaches();
    expect(await chartmogulApiKey()).toBe("cm_saved");
  });

  test("a removed key wins over the one the process booted with", async () => {
    process.env[CHARTMOGUL_KEY_ENV] = "cm_boot";
    expect(await chartmogulApiKey()).toBe("cm_boot");
    // Disconnect leaves a web-setup tombstone (env-file-edit.ts).
    const { applyEnvEdits } = await import("./env-file-edit");
    await writeFile(
      process.env.OPENSESSION_ENV_FILE!,
      applyEnvEdits(`${CHARTMOGUL_KEY_ENV}=cm_boot\n`, {
        [CHARTMOGUL_KEY_ENV]: "",
      }),
    );
    resetChartMogulCaches();
    expect(await chartmogulApiKey()).toBeNull();
  });
});

describe("requests", () => {
  test("without a key nothing is sent", async () => {
    serve({});
    await expect(chartmogulGet("/ping")).rejects.toThrow("not connected");
    expect(seen).toEqual([]);
  });

  test("a rejected key reads as a key problem", async () => {
    serve({ "/v1/ping": { data: "pong!" } });
    process.env[CHARTMOGUL_KEY_ENV] = "cm_wrong";
    await expect(chartmogulGet("/ping")).rejects.toMatchObject({
      status: 401,
      message: "ChartMogul did not accept the API key.",
    });
  });

  test("activities include their last day, so one day is a valid range", async () => {
    process.env[CHARTMOGUL_KEY_ENV] = "cm_test";
    serve({ "/v1/activities": { entries: [], has_more: false } });
    expect(nextDay("2026-11-30")).toBe("2026-12-01");
    expect(nextDay("2026-12-31")).toBe("2027-01-01");
    await listActivities({ from: "2026-12-01", to: "2026-12-01", limit: 5 });
    const sent = new URL(`http://x${seen[0]}`).searchParams;
    expect(sent.get("start-date")).toBe("2026-12-01");
    expect(sent.get("end-date")).toBe("2026-12-02");
  });

  test("a failed activities read leaves the charts standing", async () => {
    process.env[CHARTMOGUL_KEY_ENV] = "cm_test";
    serve({
      "/v1/account": { name: "Acme", currency: "USD" },
      "/v1/metrics/all": { entries: [{ date: "2026-12-01", mrr: 100_000 }] },
      "/v1/metrics/mrr": { entries: [{ date: "2026-12-01" }] },
    });
    const summary = await getChartMogulSummary(VIEW);
    expect(summary.points).toHaveLength(1);
    expect(summary.activities).toEqual([]);
    expect(summary.month.lines.every((line) => line.count === null)).toBe(true);
  });

  test("the summary reads every part and is shared until it goes stale", async () => {
    process.env[CHARTMOGUL_KEY_ENV] = "cm_test";
    serve({
      "/v1/account": { name: "Acme", currency: "EUR" },
      "/v1/metrics/all": {
        entries: [
          { date: "2026-11-30", mrr: 100_000, customers: 10 },
          { date: "2026-12-14", mrr: 110_000, customers: 11 },
        ],
      },
      "/v1/metrics/mrr": {
        entries: [
          {
            date: "2026-12-14",
            "mrr-new-business": 12_000,
            "mrr-churn": -2_000,
          },
        ],
      },
      "/v1/activities": {
        entries: [
          {
            uuid: "a",
            type: "new_biz",
            date: "2026-12-10T00:00:00",
            "activity-mrr-movement": 12_000,
            "customer-name": "Globex",
          },
        ],
        has_more: false,
      },
    });
    const summary = await getChartMogulSummary(VIEW);
    expect(summary.account).toEqual({ name: "Acme", currency: "EUR" });
    expect(summary.points.map((point) => point.mrr)).toEqual([1_000, 1_100]);
    expect(summary.month.net).toBe(100);
    expect(summary.activities[0]?.customerName).toBe("Globex");
    expect(summary.month.lines.find((line) => line.type === "new_biz")).toEqual(
      { type: "new_biz", amount: 120, count: 1 },
    );
    const requests = seen.length;
    await getChartMogulSummary(VIEW);
    expect(seen.length).toBe(requests);
    expect(seen.every((path) => !path.includes("cm_test"))).toBe(true);
  });
});
