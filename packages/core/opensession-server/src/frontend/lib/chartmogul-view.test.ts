import { describe, expect, test } from "bun:test";
import type { ChartMogulSummary } from "./api/chartmogul";
import {
  bucketLabel,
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
    range: "12m",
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
