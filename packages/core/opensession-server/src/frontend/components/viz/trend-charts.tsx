/**
 * Two more charts for the kit, drawn on Recharts like its bar chart:
 * hairline dashed gridlines over a solid floor, faint 10px ticks, and the
 * same opaque readout. Charts given one `sync` key raise the same reading
 * together, so hovering a month on one card shows it on every card.
 *
 * - `LineChart`: a value over time (MRR, customers, a rate), as a monotone
 *   curve with an optional wash under the first one. Its scale fits the data
 *   rather than starting at zero: a business growing 4% a quarter is a flat
 *   line on a zero baseline, and the trend is what the card is for. A last
 *   bucket still filling is drawn dashed.
 * - `MovementChart`: flows that add and subtract (new business up, churn
 *   down), stacked either side of a zero line, with the net as a dot.
 */

import { useId, useState } from "react";
import {
  Area,
  Bar,
  BarChart as BarChartFrame,
  CartesianGrid,
  ComposedChart,
  Line,
  ReferenceArea,
  ReferenceLine,
  Tooltip,
  XAxis,
  YAxis,
  type TooltipContentProps,
} from "recharts";
import {
  AXIS_TICK,
  CHART_MARGIN,
  fmt,
  gutterFor,
  niceRange,
  planStack,
  POINT_RING,
  shortDate,
  TOOLTIP_MOTION,
} from "../../lib/viz";
import { isTouchPrimary } from "../../lib/platform";
import { drawnWith } from "../../lib/viz";
import {
  ActiveDot,
  BarGloss,
  BarSegment,
  Groove,
  Readout,
  type Series,
} from "./chart-kit";

interface TrendRow {
  key: string;
  /** Each series' reading, or null where its line does not run. */
  solid: (number | null)[];
  /** The dashed tail: the last two readings when the last is unfinished. */
  tail: (number | null)[];
  values: number[];
}

export interface LineChartProps {
  /** The chart's accessible name. */
  label?: string;
  labels: string[];
  series: Series[];
  /** values[pointIndex][seriesIndex] */
  values: number[][];
  height?: number;
  /** Wash the area under the first series. */
  area?: boolean;
  /** Start the scale at zero instead of fitting the data. */
  zero?: boolean;
  /** The last point is a period still running: its segment is dashed and
   *  its readout says so. */
  lastInProgress?: boolean;
  /** Charts sharing a key raise the same reading together. */
  sync?: string;
  /** Dragging across the chart picks the stretch between two points, by
   *  their labels in order: the page zooms to it. */
  onZoom?: (from: string, to: string) => void;
  formatValue?: (n: number) => string;
  formatTick?: (n: number) => string;
  formatLabel?: (label: string) => string;
  /** The readout's heading for a point. Defaults to its axis label. */
  formatTitle?: (label: string) => string;
}

/** The stretch being dragged out, by point index. */
interface Drag {
  from: number;
  to: number;
}

export function LineChart({
  label: name,
  labels,
  series,
  values,
  height = 190,
  area = false,
  zero = false,
  lastInProgress = false,
  sync,
  onZoom,
  formatValue = fmt,
  formatTick,
  formatLabel = shortDate,
  formatTitle = formatLabel,
}: LineChartProps) {
  const tickLabel = formatTick ?? formatValue;
  const gradientId = useId();
  const n = labels.length;
  const [drag, setDrag] = useState<Drag | null>(null);
  const zoomable = Boolean(onZoom) && !isTouchPrimary && n > 2;
  // The hint belongs to the chart under the pointer, not to the ones
  // raising the same reading in sync with it.
  const [pointed, setPointed] = useState(false);
  const pointAt = (index: number | string | null | undefined) => {
    const i = Number(index);
    return Number.isInteger(i) && i >= 0 && i < n ? i : null;
  };
  const dragLo = drag ? Math.min(drag.from, drag.to) : 0;
  const dragHi = drag ? Math.max(drag.from, drag.to) : 0;

  const all = values.flat().filter((v) => Number.isFinite(v));
  const dataMin = all.length ? Math.min(...all) : 0;
  const dataMax = all.length ? Math.max(...all) : 1;
  const { lo, hi, ticks } = niceRange(
    zero ? Math.min(0, dataMin) : dataMin - (dataMax - dataMin) * 0.08,
    dataMax,
    3,
  );
  const dashed = lastInProgress && n > 1;
  const rows: TrendRow[] = labels.map((key, i) => {
    const row = values[i] ?? [];
    return {
      key,
      values: row,
      solid: series.map((_, j) =>
        dashed && i === n - 1 ? null : (row[j] ?? null),
      ),
      tail: series.map((_, j) =>
        dashed && i >= n - 2 ? (row[j] ?? null) : null,
      ),
    };
  });
  const first = series[0];
  // Where each line stands now, at rest; the pointer raises the rest.
  const restDot =
    (color: string) => (props: { cx?: number; cy?: number; index: number }) => {
      if (props.index !== n - 1 || props.cx === undefined) return null;
      return (
        <circle
          key="now"
          cx={props.cx}
          cy={props.cy}
          r={3}
          fill={color}
          stroke={POINT_RING}
          strokeWidth={2}
        />
      );
    };

  return (
    <ComposedChart
      responsive
      data={rows}
      margin={CHART_MARGIN}
      syncId={sync}
      syncMethod="value"
      title={name}
      style={{ width: "100%", height, userSelect: "none" }}
      onMouseDown={(state) => {
        const i = pointAt(state.activeTooltipIndex);
        if (zoomable && i !== null) setDrag({ from: i, to: i });
      }}
      onMouseMove={(state) => {
        const i = pointAt(state.activeTooltipIndex);
        if (drag && i !== null && i !== drag.to) setDrag({ ...drag, to: i });
      }}
      onMouseUp={() => {
        if (drag && dragHi > dragLo) onZoom?.(labels[dragLo]!, labels[dragHi]!);
        setDrag(null);
      }}
      onMouseEnter={() => setPointed(true)}
      onMouseLeave={() => {
        setDrag(null);
        setPointed(false);
      }}
    >
      <defs>
        {first && (
          <linearGradient id={gradientId} x1="0" x2="0" y1="0" y2="1">
            <stop offset="0%" stopColor={first.color} stopOpacity={0.34} />
            <stop offset="60%" stopColor={first.color} stopOpacity={0.1} />
            <stop offset="100%" stopColor={first.color} stopOpacity={0} />
          </linearGradient>
        )}
      </defs>
      <CartesianGrid
        vertical={false}
        stroke="var(--border)"
        strokeDasharray="2 4"
      />
      <XAxis
        dataKey="key"
        tickFormatter={formatLabel}
        tick={AXIS_TICK}
        axisLine={false}
        tickLine={false}
        tickMargin={8}
        interval="equidistantPreserveStart"
        minTickGap={20}
        padding={{ left: 6, right: 6 }}
      />
      <YAxis
        domain={[lo, hi]}
        ticks={ticks}
        tickFormatter={tickLabel}
        tick={AXIS_TICK}
        axisLine={false}
        tickLine={false}
        width={gutterFor(ticks.map(tickLabel))}
        allowDataOverflow
      />
      <ReferenceLine y={lo} stroke="var(--border)" />
      {drag && dragHi > dragLo && (
        <ReferenceArea
          x1={labels[dragLo]}
          x2={labels[dragHi]}
          fill="var(--accent)"
          fillOpacity={0.1}
          stroke="var(--accent)"
          strokeOpacity={0.4}
          strokeDasharray="3 3"
          radius={6}
        />
      )}
      <Tooltip
        cursor={{ stroke: "var(--border-strong)", strokeWidth: 1 }}
        position={{ y: 0 }}
        {...TOOLTIP_MOTION}
        content={(props: TooltipContentProps) => {
          const row = rows[Number(props.activeIndex)];
          if (!props.active || !row) return null;
          const unfinished = dashed && row === rows[n - 1];
          if (drag && dragHi > dragLo)
            return (
              <Readout
                title={`${formatTitle(labels[dragLo]!)} to ${formatTitle(labels[dragHi]!)}`}
                rows={[]}
                hint="Let go to zoom in"
              />
            );
          return (
            <Readout
              title={formatTitle(row.key)}
              note={unfinished ? "so far" : undefined}
              hint={zoomable && pointed ? "Drag across to zoom in" : undefined}
              rows={series.map((s, j) => ({
                label: s.label,
                color: s.color,
                value: formatValue(row.values[j] ?? 0),
              }))}
            />
          );
        }}
      />
      {area && first && (
        <Area
          type="monotone"
          dataKey={(row: TrendRow) => row.values[0]}
          stroke="none"
          fill={`url(#${gradientId})`}
          dot={false}
          activeDot={false}
          isAnimationActive="auto"
          animationDuration={700}
          tooltipType="none"
        />
      )}
      {series.map((s, j) => (
        <Line
          key={s.label}
          type="monotone"
          dataKey={(row: TrendRow) => row.solid[j]}
          name={s.label}
          stroke={s.color}
          strokeWidth={2.5}
          strokeLinecap="round"
          // The line glows faintly in its own colour, lit like the glass
          // it sits in rather than drawn on paper.
          style={{
            filter: `drop-shadow(0 3px 6px color-mix(in srgb, ${s.color} 35%, transparent))`,
          }}
          dot={dashed ? false : restDot(s.color)}
          activeDot={(props) =>
            props.index === n - 1 && dashed ? null : (
              <ActiveDot
                key="active"
                cx={props.cx}
                cy={props.cy}
                color={s.color}
              />
            )
          }
          isAnimationActive="auto"
          animationDuration={700}
        />
      ))}
      {dashed &&
        series.map((s, j) => (
          <Line
            key={`${s.label}-so-far`}
            type="monotone"
            dataKey={(row: TrendRow) => row.tail[j]}
            stroke={s.color}
            strokeWidth={2.5}
            strokeOpacity={0.75}
            strokeDasharray="3 4"
            strokeLinecap="round"
            dot={restDot(s.color)}
            activeDot={(props) =>
              props.index === n - 1 ? (
                <ActiveDot
                  key="active"
                  cx={props.cx}
                  cy={props.cy}
                  color={s.color}
                />
              ) : null
            }
            tooltipType="none"
            isAnimationActive="auto"
            animationDuration={700}
          />
        ))}
    </ComposedChart>
  );
}

export interface MovementChartProps {
  /** The chart's accessible name. */
  label?: string;
  labels: string[];
  /** Flows stacked up from zero, bottom first. */
  gains: Series[];
  /** Flows stacked down from zero, top first. Values are negative. */
  losses: Series[];
  /** values[bucket] = [...gains, ...losses] */
  values: number[][];
  /** The net per bucket, drawn as a dot. */
  net: number[];
  netColor?: string;
  /** The last bucket is still running (this month so far): drawn faded, so
   *  a short bar reads as unfinished rather than as a bad month. */
  lastInProgress?: boolean;
  /** Charts sharing a key raise the same reading together. */
  sync?: string;
  height?: number;
  formatValue?: (n: number) => string;
  formatTick?: (n: number) => string;
  formatLabel?: (label: string) => string;
  formatTitle?: (label: string) => string;
}

interface MovementRow {
  key: string;
  values: number[];
  net: number;
  /** Whether anything moved: a quiet bucket has no net to mark. */
  moved: boolean;
}

export function MovementChart({
  label: name,
  labels,
  gains,
  losses,
  values,
  net,
  netColor = "var(--text)",
  lastInProgress = false,
  sync,
  height = 220,
  formatValue = fmt,
  formatTick,
  formatLabel = shortDate,
  formatTitle = formatLabel,
}: MovementChartProps) {
  const tickLabel = formatTick ?? formatValue;
  const gloss = useId();
  const n = labels.length;
  const all = [...gains, ...losses];

  const up = values.map((row) =>
    row.slice(0, gains.length).reduce((a, v) => a + Math.max(0, v), 0),
  );
  const down = values.map((row) =>
    row.slice(gains.length).reduce((a, v) => a + Math.min(0, v), 0),
  );
  const { lo, hi, ticks } = niceRange(
    Math.min(0, ...down, ...net),
    Math.max(0, ...up, ...net),
    4,
  );
  const rows: MovementRow[] = labels.map((key, i) => ({
    key,
    values: values[i] ?? [],
    net: net[i] ?? 0,
    moved: (values[i] ?? []).some((v) => v !== 0),
  }));
  const gainIdx = gains.map((_, j) => j);
  const lossIdx = losses.map((_, j) => gains.length + j);
  const plans = new Map([
    ...planStack(values, gainIdx, 1),
    ...planStack(values, lossIdx, -1),
  ]);
  const faded = lastInProgress ? n - 1 : -1;

  return (
    // A bar chart frame, not a composed one, for the bucket-wide hover band
    // drawn under the bars; the net still rides on it as a line of dots.
    <BarChartFrame
      responsive
      style={{ width: "100%", height }}
      data={rows}
      margin={CHART_MARGIN}
      stackOffset="sign"
      barCategoryGap="26%"
      syncId={sync}
      syncMethod="value"
      title={name}
    >
      <BarGloss id={gloss} colors={all.map((s) => s.color)} />
      <CartesianGrid
        vertical={false}
        stroke="var(--border)"
        strokeDasharray="2 4"
      />
      <XAxis
        dataKey="key"
        tickFormatter={formatLabel}
        tick={AXIS_TICK}
        axisLine={false}
        tickLine={false}
        tickMargin={8}
        interval="equidistantPreserveStart"
        minTickGap={20}
      />
      <YAxis
        domain={[lo, hi]}
        ticks={ticks}
        tickFormatter={tickLabel}
        tick={AXIS_TICK}
        axisLine={false}
        tickLine={false}
        width={gutterFor(ticks.map(tickLabel))}
        allowDataOverflow
      />
      <ReferenceLine y={0} stroke="var(--border)" />
      <Tooltip
        cursor={false}
        position={{ y: 0 }}
        {...TOOLTIP_MOTION}
        content={(props: TooltipContentProps) => {
          const row = rows[Number(props.activeIndex)];
          if (!props.active || !row) return null;
          return (
            <Readout
              title={formatTitle(row.key)}
              note={
                lastInProgress && row === rows[n - 1] ? "so far" : undefined
              }
              rows={[
                ...all
                  .map((s, j) => ({ s, raw: row.values[j] ?? 0 }))
                  .filter(({ raw }) => raw !== 0)
                  .map(({ s, raw }) => ({
                    label: s.label,
                    color: s.color,
                    value: formatValue(raw),
                  })),
                {
                  label: "Net",
                  color: netColor,
                  value: formatValue(row.net),
                  strong: true,
                },
              ]}
            />
          );
        }}
      />
      {all.map((s, j) => {
        const plan = plans.get(j);
        return (
          <Bar
            key={s.label}
            dataKey={(row: MovementRow) => row.values[j] ?? 0}
            name={s.label}
            stackId="flows"
            maxBarSize={28}
            fill={`url(#${gloss}-${j})`}
            // The stack stands in one groove, the height of the plot.
            background={j === 0 ? <Groove /> : false}
            {...drawnWith(<BarSegment plan={plan} fadedIndex={faded} />)}
            isAnimationActive="auto"
            animationDuration={600}
          />
        );
      })}
      <Line
        dataKey={(row: MovementRow) => row.net}
        name="Net"
        stroke="none"
        legendType="none"
        dot={(props) =>
          rows[props.index]?.moved ? (
            <circle
              key={props.index}
              cx={props.cx}
              cy={props.cy}
              r={3.5}
              fill={netColor}
              stroke={POINT_RING}
              strokeWidth={2}
              opacity={props.index === faded ? 0.5 : 1}
            />
          ) : null
        }
        activeDot={(props) =>
          rows[props.index]?.moved ? (
            <ActiveDot
              key="active"
              cx={props.cx}
              cy={props.cy}
              color={netColor}
            />
          ) : null
        }
        isAnimationActive={false}
      />
    </BarChartFrame>
  );
}
