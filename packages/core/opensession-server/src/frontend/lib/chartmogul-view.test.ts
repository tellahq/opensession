import { describe, expect, test } from "bun:test";
import type { ChartMogulInterval, ChartMogulSummary } from "./api/chartmogul";
import {
  autoInterval,
  bucketLabel,
  bucketTitle,
  intervalsFor,
  lastBucketPartial,
  monthTitle,
  parseStoredView,
  periodLabel,
  presetDays,
  presetFor,
  RANGE_PRESETS,
  RANGE_SHORTCUTS,
  resolveView,
  zoomRange,
  chartmogulSnapshot,
  completePoints,
  moneyFormat,
  pointDelta,
  relativeDelta,
  sinceLabel,
  spansYears,
} from "./chartmogul-view";

const point = (date: string, mrr: number, churn = 2) => ({
  date,
  mrr,
  arr: mrr * 12,
  arpa: 350,
  asp: 3800,
  customers: Math.round(mrr / 350),
  customerChurnRate: churn,
  mrrChurnRate: churn / 2,
  ltv: 15000,
});

describe("money", () => {
  const usd = moneyFormat("USD");
  test("whole units, compact past ten thousand, signed for a change", () => {
    expect(usd.full(347_497.4)).toBe("$347,497");
    expect(usd.compact(4_169_958)).toBe("$4.2M");
    expect(usd.compact(466)).toBe("$466");
    expect(usd.compact(73.8)).toBe("$73.80");
    expect(usd.signed(407)).toBe("+$407");
    expect(usd.signed(-96.8)).toBe("−$96.80");
    expect(usd.signed(0)).toBe("$0");
  });
  test("an account's currency, and USD for one Intl cannot read", () => {
    expect(moneyFormat("EUR").full(1200)).toBe("€1,200");
    expect(moneyFormat("nope").full(1200)).toBe("$1,200");
  });
});

describe("deltas", () => {
  test("growth is good news, and churn going up is not", () => {
    expect(relativeDelta(100, 104.5)).toEqual({ label: "+4.5%", good: true });
    expect(relativeDelta(100, 90)).toEqual({ label: "−10.0%", good: false });
    expect(pointDelta(2.5, 3)).toEqual({ label: "+0.5 pts", good: false });
    expect(pointDelta(3, 2.5)).toEqual({ label: "−0.5 pts", good: true });
    expect(relativeDelta(0, 10)).toBeUndefined();
    expect(pointDelta(2, 2)).toEqual({ label: "0 pts", good: null });
  });
});

describe("periods", () => {
  test("months name the year only when the range crosses one", () => {
    expect(spansYears(["2026-01-31", "2026-12-01"])).toBe(false);
    expect(spansYears(["2025-12-31", "2026-12-01"])).toBe(true);
    expect(bucketLabel("2026-03-31", "month", false)).toBe("Mar");
    expect(bucketLabel("2025-03-31", "month", true)).toBe("Mar 25");
    expect(bucketLabel("2026-03-04", "day", false)).toBe("Mar 4");
    expect(sinceLabel("2026-01-31", "month", false)).toBe("vs Jan");
    expect(sinceLabel("2025-01-31", "month")).toBe("vs Jan 2025");
  });
  test("rates leave out the period that is still running", () => {
    const points = [
      point("2026-10-31", 1),
      point("2026-11-30", 2),
      point("2026-12-01", 3, 0),
    ];
    expect(completePoints(points).map((p) => p.date)).toEqual([
      "2026-10-31",
      "2026-11-30",
    ]);
    expect(completePoints(points.slice(0, 1))).toHaveLength(1);
  });
});

test("the snapshot an Ask starts from carries the range and this month", () => {
  const summary: ChartMogulSummary = {
    account: { name: "Acme", currency: "USD" },
    interval: "month",
    from: "2026-01-01",
    to: "2026-12-14",
    points: [point("2026-11-30", 340_000), point("2026-12-14", 347_497)],
    movements: [
      {
        date: "2026-12-14",
        newBusiness: 466,
        expansion: 235,
        reactivation: 73.8,
        contraction: -96.8,
        churn: -271,
        net: 407,
      },
    ],
    month: {
      from: "2026-12-01",
      to: "2026-12-14",
      lines: [
        { type: "new_biz", amount: 466, count: 21 },
        { type: "churn", amount: -271, count: null },
      ],
      net: 407,
    },
    activities: [
      {
        id: "a",
        date: "2026-12-13T08:00:00",
        type: "churn",
        customerName: "Globex",
        customerUuid: "cus_1",
        amount: -120,
        description: "cancelled the Pro plan",
      },
    ],
    fetchedAt: "2026-12-14T10:00:00Z",
  };
  const text = chartmogulSnapshot(summary);
  expect(text).toContain(
    "ChartMogul · Acme (USD), 2026-01-01 to 2026-12-14, by month",
  );
  expect(text).toContain("| 2026-12-14 | $347,497 |");
  expect(text).toContain("- New business: $466 from 21 customers");
  expect(text).toContain("- Churn: -$271\n");
  expect(text).toContain("- Net MRR change: $407");
  expect(text).toContain("Globex: churn −$120 (cancelled the Pro plan)");
});

describe("ranges", () => {
  const today = "2026-12-14";
  const named = (label: string) =>
    presetDays(
      [...RANGE_PRESETS, ...RANGE_SHORTCUTS].find((p) => p.label === label)!,
      today,
    );

  test("presets and named spans are worked out from today", () => {
    expect(named("30d")).toEqual(["2026-11-15", "2026-12-14"]);
    expect(named("12m")).toEqual(["2026-01-01", "2026-12-14"]);
    expect(named("This month")).toEqual(["2026-12-01", "2026-12-14"]);
    expect(named("Last month")).toEqual(["2026-11-01", "2026-11-30"]);
    expect(named("This quarter")).toEqual(["2026-10-01", "2026-12-14"]);
    expect(named("Last quarter")).toEqual(["2026-07-01", "2026-09-30"]);
    expect(named("Year to date")).toEqual(["2026-01-01", "2026-12-14"]);
    expect(named("Last year")).toEqual(["2025-01-01", "2025-12-31"]);
    expect(presetFor("2026-11-01", "2026-11-30", today)).toBe("Last month");
    expect(presetFor("2026-11-02", "2026-11-30", today)).toBeUndefined();
  });

  test("a span offers the buckets that chart it, and opens on one", () => {
    expect(intervalsFor("2026-12-01", "2026-12-14")).toEqual(["day"]);
    expect(intervalsFor("2026-11-15", "2026-12-14")).toEqual(["day", "week"]);
    expect(intervalsFor("2026-01-01", "2026-12-14")).toEqual([
      "week",
      "month",
      "quarter",
    ]);
    expect(intervalsFor("2016-01-01", "2026-12-14")).toEqual([
      "month",
      "quarter",
    ]);
    expect(autoInterval("2026-11-15", "2026-12-14")).toBe("day");
    expect(autoInterval("2026-09-16", "2026-12-14")).toBe("week");
    expect(autoInterval("2026-01-01", "2026-12-14")).toBe("month");
    expect(autoInterval("2016-01-01", "2026-12-14")).toBe("quarter");
  });

  test("a kept view is reopened by name, and its interval only if it fits", () => {
    expect(resolveView(null, today)).toEqual({
      from: "2026-01-01",
      to: "2026-12-14",
      interval: "month",
      pickedInterval: false,
    });
    expect(resolveView({ preset: "30d", interval: "week" }, today)).toEqual({
      from: "2026-11-15",
      to: "2026-12-14",
      interval: "week",
      pickedInterval: true,
    });
    // Days do not chart twelve months: the picked bucket gives way.
    expect(
      resolveView({ preset: "12m", interval: "day" }, today),
    ).toMatchObject({ interval: "month", pickedInterval: false });
    expect(
      resolveView({ from: "2026-03-01", to: "2026-05-31" }, today),
    ).toMatchObject({ from: "2026-03-01", to: "2026-05-31", interval: "week" });
    expect(
      resolveView({ from: "nope", to: "2026-05-31" }, today),
    ).toMatchObject({ from: "2026-01-01", to: today });
  });

  test("a kept view is read back field by field", () => {
    expect(
      parseStoredView(
        '{"from":"2026-03-01","to":"2026-03-31","interval":"week"}',
      ),
    ).toEqual({ from: "2026-03-01", to: "2026-03-31", interval: "week" });
    expect(parseStoredView('{"preset":"12m","interval":"hour"}')).toEqual({
      preset: "12m",
    });
    expect(parseStoredView("not json")).toBeNull();
    expect(parseStoredView("[]")).toBeNull();
  });

  test("a rate names the whole period it is read from", () => {
    expect(periodLabel("2026-11-30", "month", today)).toBe("November");
    expect(periodLabel("2025-11-30", "month", today)).toBe("November 2025");
    expect(periodLabel("2026-11-29", "week", today)).toBe("Week to Nov 29");
    expect(periodLabel("2026-09-30", "quarter", today)).toBe("Q3");
    expect(periodLabel("2025-09-30", "quarter", today)).toBe("Q3 2025");
    expect(periodLabel("2026-11-30", "day", today)).toBe("Nov 30");
  });

  test("a dragged stretch zooms to the days its buckets cover", () => {
    const summary = {
      from: "2026-01-01",
      points: ["2026-01-31", "2026-02-28", "2026-03-31", "2026-04-30"].map(
        (date) => point(date, 1),
      ),
    };
    expect(zoomRange("2026-02-28", "2026-03-31", summary, today)).toEqual([
      "2026-02-01",
      "2026-03-31",
    ]);
    expect(zoomRange("2026-01-31", "2026-02-28", summary, today)).toEqual([
      "2026-01-01",
      "2026-02-28",
    ]);
    expect(zoomRange("2026-03-31", "2027-01-31", summary, today)).toEqual([
      "2026-03-01",
      today,
    ]);
  });

  test("quarters read as quarters", () => {
    expect(bucketLabel("2026-03-31", "quarter", false)).toBe("Q1");
    expect(bucketLabel("2025-12-31", "quarter", true)).toBe("Q4 25");
    expect(bucketTitle("2026-09-30", "quarter")).toBe("Q3 2026");
    expect(sinceLabel("2025-12-31", "quarter")).toBe("vs Q4 2025");
  });

  test("the breakdown names the month it covers", () => {
    expect(monthTitle({ from: "2026-12-01", to: today }, today)).toBe(
      "December so far",
    );
    expect(monthTitle({ from: "2026-03-01", to: "2026-03-31" }, today)).toBe(
      "March",
    );
    expect(monthTitle({ from: "2025-03-01", to: "2025-03-31" }, today)).toBe(
      "March 2025",
    );
    expect(monthTitle({ from: "2026-03-01", to: "2026-03-14" }, today)).toBe(
      "Mar 1 – Mar 14, 2026",
    );
  });

  test("only a bucket still filling is left out of the rates", () => {
    const partial = (
      to: string,
      interval: ChartMogulInterval,
      dates: string[] = [],
    ) =>
      lastBucketPartial(
        { to, interval, points: dates.map((date) => point(date, 1)) },
        today,
      );
    expect(partial(today, "month")).toBe(true);
    expect(partial("2026-09-30", "month")).toBe(false);
    expect(partial("2026-09-14", "month")).toBe(true);
    expect(partial("2026-09-30", "quarter")).toBe(false);
    expect(partial("2026-08-31", "quarter")).toBe(true);
    // Weeks end on Sundays: a range to a Wednesday ends three days in.
    expect(partial("2026-09-30", "week", ["2026-09-27", "2026-09-30"])).toBe(
      true,
    );
    expect(partial("2026-09-27", "week", ["2026-09-20", "2026-09-27"])).toBe(
      false,
    );
    expect(partial("2026-09-30", "day", ["2026-09-29", "2026-09-30"])).toBe(
      false,
    );
  });
});
