import { describe, expect, test } from "bun:test";
import {
  isChartId,
  shapeProblem,
  STANDARD_CHARTS,
  toCell,
  validateNewChart,
} from "./mcp-analytics-charts";

describe("mcp analytics charts", () => {
  test("cells reach the page as numbers, text or null", () => {
    expect(toCell(3)).toBe(3);
    expect(toCell(Number.NaN)).toBeNull();
    expect(toCell(undefined)).toBeNull();
    expect(toCell(["a", 1])).toBe('["a",1]');
    expect(toCell(true)).toBe("true");
  });

  test("a result must suit the kind it is drawn as", () => {
    expect(shapeProblem("table", { columns: ["a"], rows: [["x"]] })).toBeNull();
    expect(shapeProblem("bar", { columns: ["a"], rows: [] })).toContain(
      "two columns",
    );
    expect(
      shapeProblem("bar", { columns: ["name", "n"], rows: [["x", "12"]] }),
    ).toBeNull();
    expect(
      shapeProblem("line", {
        columns: ["at", "n", "who"],
        rows: [["2026-12-01", 1, "kent"]],
      }),
    ).toContain("who");
  });

  test("a new chart needs a title and one SELECT", () => {
    const base = { title: "Calls", kind: "bar" as const, query: "select 1, 2" };
    expect(validateNewChart(base)).toBeNull();
    expect(validateNewChart({ ...base, title: " " })).toContain("title");
    expect(
      validateNewChart({ ...base, query: "delete from events" }),
    ).toContain("SELECT");
  });

  test("ids are standard or generated, never a path", () => {
    for (const chart of STANDARD_CHARTS) expect(isChartId(chart.id)).toBe(true);
    expect(isChartId("chart-01a2364f-f03b-7402-8d74-ecb9d0281720")).toBe(true);
    expect(isChartId("../dashboard")).toBe(false);
    expect(isChartId("chart-x")).toBe(false);
  });

  test("every standard query binds the page's range", () => {
    for (const chart of STANDARD_CHARTS) {
      expect(chart.query).toContain("{since}");
      expect(chart.query).toContain("{event}");
    }
  });
});
