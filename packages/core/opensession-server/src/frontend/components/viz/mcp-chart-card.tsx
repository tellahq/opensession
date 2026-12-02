import * as stylex from "@stylexjs/stylex";
import { useEffect, useState } from "react";
import {
  fetchMcpChartData,
  type McpAnalyticsRange,
  type McpChart,
  type McpChartData,
} from "../../lib/api";
import { errorMessage } from "../../lib/error-message";
import { mcpAnalyticsScale } from "../../lib/mcp-analytics.stylex";
import { bucketLabel, bucketTitle } from "../../lib/mcp-analytics-view";
import {
  barRows,
  cellText,
  columnLabel,
  formatTick,
  formatValue,
  lineData,
} from "../../lib/mcp-chart-view";
import { slot } from "../../lib/viz";
import { Button } from "../../ui/button";
import { MENU_ICON, Menu } from "../../ui/menu";
import { InlineAlert, Skeleton, SkeletonBar } from "../../ui/state";
import {
  color,
  controlHeight,
  radius,
  space,
  stroke,
  text,
  weight,
} from "../../ui/tokens.stylex";
import { IconDotsHorizontal, IconPin, IconTrash } from "../icons";
import { ChartCard } from "./chart-kit";
import { LineChart } from "./trend-charts";

const truncate = {
  overflow: "hidden",
  textOverflow: "ellipsis",
  whiteSpace: "nowrap",
} as const;

const styles = stylex.create({
  list: { display: "flex", flexDirection: "column" },
  row: {
    display: "flex",
    flexDirection: "column",
    gap: space.s4,
    paddingBlock: space.s8,
    borderBottomStyle: "solid",
    borderBottomWidth: { default: stroke.hairline, ":last-child": 0 },
    borderBottomColor: color.line,
  },
  rowHead: { display: "flex", alignItems: "baseline", gap: space.s10 },
  label: {
    ...truncate,
    minWidth: 0,
    flex: 1,
    fontSize: text.label,
    fontWeight: weight.medium,
    color: color.fg,
  },
  meta: {
    ...truncate,
    fontSize: text.meta,
    fontWeight: weight.regular,
    color: color.faint,
  },
  value: {
    fontSize: text.label,
    fontWeight: weight.medium,
    fontVariantNumeric: "tabular-nums",
    color: color.fg,
  },
  track: {
    height: space.s6,
    borderRadius: radius.pill,
    backgroundColor: color.hover,
    overflow: "hidden",
  },
  fill: { height: "100%", borderRadius: radius.pill },
  table: { overflowX: "auto" },
  tableRow: {
    display: "grid",
    gap: space.s10,
    minHeight: controlHeight.lg,
    alignItems: "center",
    borderBottomStyle: "solid",
    borderBottomWidth: { default: stroke.hairline, ":last-child": 0 },
    borderBottomColor: color.line,
    fontSize: text.label,
    color: color.fg,
    fontVariantNumeric: "tabular-nums",
  },
  tableHead: {
    fontSize: text.meta,
    fontWeight: weight.medium,
    color: color.faint,
  },
  cell: { ...truncate, minWidth: mcpAnalyticsScale.tableCell },
  empty: {
    margin: 0,
    paddingBlock: space.s24,
    textAlign: "center",
    fontSize: text.label,
    fontWeight: weight.regular,
    color: color.dim,
  },
  more: { alignSelf: "flex-start", marginTop: space.s6 },
  ghost: {
    display: "flex",
    flexDirection: "column",
    gap: space.s12,
    paddingBlock: space.s12,
  },
});

const ROWS = 8;

function BarRows({ chart, data }: { chart: McpChart; data: McpChartData }) {
  const [all, setAll] = useState(false);
  const rows = barRows(data);
  const value = formatValue(chart.format);
  const shown = all ? rows : rows.slice(0, ROWS);
  return (
    <div {...stylex.props(styles.list)}>
      {shown.map((row, i) => (
        <div key={`${row.label}-${i}`} {...stylex.props(styles.row)}>
          <div {...stylex.props(styles.rowHead)}>
            <span {...stylex.props(styles.label)}>{row.label}</span>
            {row.extra.length > 0 && (
              <span {...stylex.props(styles.meta)}>
                {row.extra.map((e) => `${e.value} ${e.name}`).join(" · ")}
              </span>
            )}
            <span {...stylex.props(styles.value)}>{value(row.value)}</span>
          </div>
          <div {...stylex.props(styles.track)}>
            <div
              {...stylex.props(styles.fill)}
              style={{
                width: `${row.share * 100}%`,
                backgroundColor: slot(1),
              }}
            />
          </div>
        </div>
      ))}
      {rows.length > ROWS && (
        <Button
          variant="ghost"
          size="sm"
          xstyle={styles.more}
          onClick={() => setAll(!all)}
        >
          {all ? "Show less" : `Show all ${rows.length}`}
        </Button>
      )}
    </div>
  );
}

function TableRows({ data }: { data: McpChartData }) {
  const [all, setAll] = useState(false);
  const shown = all ? data.rows : data.rows.slice(0, ROWS);
  const grid = {
    gridTemplateColumns: `repeat(${data.columns.length}, minmax(0, 1fr))`,
  };
  return (
    <div {...stylex.props(styles.list)}>
      <div {...stylex.props(styles.table)}>
        <div {...stylex.props(styles.tableRow, styles.tableHead)} style={grid}>
          {data.columns.map((column) => (
            <span key={column} {...stylex.props(styles.cell)}>
              {columnLabel(column)}
            </span>
          ))}
        </div>
        {shown.map((row, i) => (
          <div key={i} {...stylex.props(styles.tableRow)} style={grid}>
            {data.columns.map((column, c) => (
              <span key={column} {...stylex.props(styles.cell)}>
                {cellText(row[c])}
              </span>
            ))}
          </div>
        ))}
      </div>
      {data.rows.length > ROWS && (
        <Button
          variant="ghost"
          size="sm"
          xstyle={styles.more}
          onClick={() => setAll(!all)}
        >
          {all ? "Show less" : `Show all ${data.rows.length}`}
        </Button>
      )}
    </div>
  );
}

function ChartBody({
  chart,
  data,
  bucket,
}: {
  chart: McpChart;
  data: McpChartData;
  bucket: "hour" | "day";
}) {
  if (data.rows.length === 0)
    return <p {...stylex.props(styles.empty)}>Nothing in this range.</p>;
  if (chart.kind === "bar") return <BarRows chart={chart} data={data} />;
  if (chart.kind === "table") return <TableRows data={data} />;
  const line = lineData(data);
  return (
    <LineChart
      label={chart.title}
      labels={line.labels}
      series={line.names.map((label, i) => ({
        label,
        color: line.colors[i]!,
      }))}
      values={line.values}
      area
      zero
      lastInProgress={line.times}
      formatValue={formatValue(chart.format)}
      formatTick={formatTick(chart.format)}
      formatLabel={(label) => (line.times ? bucketLabel(label, bucket) : label)}
      formatTitle={(label) => (line.times ? bucketTitle(label, bucket) : label)}
    />
  );
}

/**
 * One chart on the PostHog page's dashboard: a standard one or one a
 * session saved. It reads its own rows for the page's range, so a slow
 * query holds up only its card.
 */
export function McpChartCard({
  chart,
  range,
  bucket,
  reload,
  onUnpin,
  onDelete,
}: {
  chart: McpChart;
  range: McpAnalyticsRange;
  bucket: "hour" | "day";
  /** Bumped by the page's Refresh. */
  reload: number;
  onUnpin: () => void;
  onDelete?: () => void;
}) {
  const [data, setData] = useState<McpChartData | null>(null);
  const [error, setError] = useState("");
  const [retry, setRetry] = useState(0);

  useEffect(() => {
    let alive = true;
    fetchMcpChartData(chart.id, range, { refresh: reload > 0 || retry > 0 })
      .then((next) => {
        if (!alive) return;
        setData(next);
        setError("");
      })
      .catch(
        (e) => alive && setError(errorMessage(e, "Failed to load the chart")),
      );
    return () => {
      alive = false;
    };
  }, [chart.id, chart.query, range, reload, retry]);

  const line = chart.kind === "line" && data ? lineData(data) : null;
  const subtitle = [
    chart.description,
    chart.createdBy && !chart.standard ? `by ${chart.createdBy}` : "",
  ]
    .filter(Boolean)
    .join(" · ");

  return (
    <ChartCard
      title={chart.title}
      subtitle={subtitle || undefined}
      series={
        line && line.names.length > 1
          ? line.names.map((label, i) => ({ label, color: line.colors[i]! }))
          : undefined
      }
      actions={
        <Menu.Root>
          <Menu.Trigger
            render={
              <Button
                variant="ghost"
                size="sm"
                icon={<IconDotsHorizontal size={20} />}
                aria-label={`${chart.title} options`}
              />
            }
          />
          <Menu.Popup align="end">
            <Menu.Item onClick={onUnpin}>
              <IconPin size={20} className={MENU_ICON} />
              Remove from dashboard
            </Menu.Item>
            {onDelete && (
              <Menu.Item onClick={onDelete} tone="danger">
                <IconTrash size={20} />
                Delete chart
              </Menu.Item>
            )}
          </Menu.Popup>
        </Menu.Root>
      }
    >
      {error ? (
        <InlineAlert appearance="plain" onRetry={() => setRetry((n) => n + 1)}>
          {error}
        </InlineAlert>
      ) : data ? (
        <ChartBody chart={chart} data={data} bucket={bucket} />
      ) : (
        <Skeleton label={`Loading ${chart.title}`}>
          <div {...stylex.props(styles.ghost)}>
            <SkeletonBar width="86%" />
            <SkeletonBar width="64%" />
            <SkeletonBar width="72%" />
            <SkeletonBar width="40%" />
          </div>
        </Skeleton>
      )}
    </ChartCard>
  );
}
