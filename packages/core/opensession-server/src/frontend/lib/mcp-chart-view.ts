// Drawing a chart from a HogQL result on the MCP analytics page
// (components/viz/mcp-chart-card.tsx): which columns are the time, the
// series and the labels, and how a value reads. Pure, so it is tested
// without a browser.

import type {
  McpChartCell,
  McpChartData,
  McpChartFormat,
} from "./api/mcp-analytics";
import { slot } from "./viz";

/** A cell as a number: text that reads as one counts, anything else is 0. */
const toNumber = (value: McpChartCell) => {
  const n = value === null || value === "" ? NaN : Number(value);
  return Number.isFinite(n) ? n : 0;
};

const isNumeric = (value: McpChartCell) =>
  value !== null && value !== "" && Number.isFinite(Number(value));

/** "failing_sessions" → "Failing sessions". */
export function columnLabel(column: string): string {
  const words = column.replace(/[_.$]+/g, " ").trim();
  if (!words) return column;
  return words[0]!.toUpperCase() + words.slice(1);
}

export function formatValue(format: McpChartFormat): (n: number) => string {
  if (format === "percent")
    return (n) => `${n >= 10 || n === 0 ? Math.round(n) : n.toFixed(1)}%`;
  if (format === "duration_ms")
    return (n) =>
      n < 1000
        ? `${Math.round(n)} ms`
        : n < 60_000
          ? `${(n / 1000).toFixed(n < 10_000 ? 1 : 0)} s`
          : `${(n / 60_000).toFixed(1)} min`;
  return (n) =>
    Number.isInteger(n)
      ? n.toLocaleString("en-US")
      : n.toLocaleString("en-US", { maximumFractionDigits: 2 });
}

/** A compact tick for the value axis. */
export function formatTick(format: McpChartFormat): (n: number) => string {
  if (format !== "number") return formatValue(format);
  return (n) =>
    new Intl.NumberFormat("en", {
      notation: "compact",
      maximumFractionDigits: 1,
    }).format(n);
}

/** Failures read red wherever they are charted. */
const BAD = /fail|error/i;

export function seriesColors(names: string[]): string[] {
  let next = 1;
  return names.map((name) => {
    if (BAD.test(name)) return slot(8);
    const color = slot(next);
    next = next === 7 ? 1 : next + 1;
    return color;
  });
}

export interface LineData {
  labels: string[];
  names: string[];
  colors: string[];
  values: number[][];
  /** The first column reads as times. */
  times: boolean;
}

export function lineData(data: McpChartData): LineData {
  const names = data.columns.slice(1);
  const labels = data.rows.map((row) => String(row[0] ?? ""));
  return {
    labels,
    names: names.map(columnLabel),
    colors: seriesColors(names),
    values: data.rows.map((row) => names.map((_, i) => toNumber(row[i + 1]))),
    times:
      labels.length > 0 &&
      labels.every((label) => !Number.isNaN(Date.parse(label))),
  };
}

export interface BarRow {
  label: string;
  value: number;
  /** Share of the biggest value, 0-1, for the bar's length. */
  share: number;
  /** The other columns, named. */
  extra: Array<{ name: string; value: string }>;
}

/** The rows of a bar chart. The bar's own value reads in the chart's
 *  format at the call site; the other columns are counts. */
export function barRows(data: McpChartData): BarRow[] {
  const values = data.rows.map((row) => toNumber(row[1]));
  const max = Math.max(0, ...values);
  const plain = formatValue("number");
  return data.rows.map((row, i) => ({
    label: String(row[0] ?? "") || "None",
    value: values[i]!,
    share: max > 0 ? Math.max(0, values[i]!) / max : 0,
    extra: data.columns.slice(2).map((name, j) => {
      const raw = row[j + 2];
      return {
        name: columnLabel(name).toLowerCase(),
        value: isNumeric(raw ?? null)
          ? plain(toNumber(raw ?? null))
          : String(raw ?? ""),
      };
    }),
  }));
}

/** A table cell as text. */
export function cellText(value: McpChartCell): string {
  if (value === null) return "";
  return isNumeric(value) && String(Number(value)) === String(value)
    ? formatValue("number")(Number(value))
    : String(value);
}
