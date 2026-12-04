import { describe, expect, test } from "bun:test";
import {
  barRows,
  cellText,
  columnLabel,
  formatValue,
  lineData,
  seriesColors,
} from "./mcp-chart-view";

const data = (
  columns: string[],
  rows: Array<Array<string | number | null>>,
) => ({
  columns,
  rows,
  truncated: false,
  fetchedAt: "2026-12-02T10:00:00.000Z",
});

describe("mcp chart view", () => {
  test("a line chart's first column is the time, the rest are series", () => {
    const line = lineData(
      data(
        ["at", "sessions", "failing_sessions"],
        [
          ["2026-12-01T00:00:00Z", 10, 2],
          ["2026-12-02T00:00:00Z", "12", null],
        ],
      ),
    );
    expect(line.times).toBe(true);
    expect(line.names).toEqual(["Sessions", "Failing sessions"]);
    expect(line.values).toEqual([
      [10, 2],
      [12, 0],
    ]);
    expect(line.colors[1]).toBe("var(--viz-8)");
  });

  test("bars are sized against the biggest and name the other columns", () => {
    const rows = barRows(
      data(
        ["client", "sessions", "calls"],
        [
          ["claude-code", 40, 1200],
          ["", 10, 15],
        ],
      ),
    );
    expect(rows.map((r) => [r.label, r.share])).toEqual([
      ["claude-code", 1],
      ["None", 0.25],
    ]);
    expect(rows[0]!.extra).toEqual([{ name: "calls", value: "1,200" }]);
  });

  test("values read in their format", () => {
    expect(formatValue("duration_ms")(820)).toBe("820 ms");
    expect(formatValue("duration_ms")(22_968)).toBe("23 s");
    expect(formatValue("percent")(4.25)).toBe("4.3%");
    expect(formatValue("number")(18432)).toBe("18,432");
    expect(cellText(null)).toBe("");
    expect(cellText("007")).toBe("007");
    expect(cellText(1234)).toBe("1,234");
  });

  test("names and colours", () => {
    expect(columnLabel("$mcp_tool_name")).toBe("Mcp tool name");
    expect(seriesColors(["calls", "errors", "users"])).toEqual([
      "var(--viz-1)",
      "var(--viz-8)",
      "var(--viz-2)",
    ]);
  });
});
