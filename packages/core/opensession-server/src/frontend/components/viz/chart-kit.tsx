/**
 * The chart kit the dashboards share (Analytics, ChartMogul): the validated
 * palette, stat tiles, chart cards with their legend, and hand-rolled SVG
 * charts with hover readouts. One look for every number the app draws, so a
 * new dashboard is composition, not a fresh chart style.
 */

import React, { useId } from "react";
import {
  Bar,
  BarChart as BarChartFrame,
  CartesianGrid,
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
  niceTicks,
  drawnWith,
  planStack,
  shortDate,
  TOOLTIP_MOTION,
  VIZ_STYLE,
} from "../../lib/viz";
import { Button } from "../../ui/button";
import { Card } from "../../ui/card";
import { cn } from "../../ui/cn";
import { Dot } from "../../ui/status";
import { BarSegment, HoverBand, Readout } from "./chart-parts";

/** A dashboard's card: the raised plate, and under Glass the composer's
 *  material (a translucent paper with a sheen and a lit rim, see
 *  `[data-viz-card]` in styles/base-material.css), so the numbers sit in
 *  the same glass as the input that asks about them. */
export function VizCard({
  className,
  ...props
}: React.ComponentProps<typeof Card>) {
  return (
    <Card
      data-viz-card=""
      className={cn("min-w-0 bg-raised", className)}
      {...props}
    />
  );
}

/** Each series' bar fill: its colour lit at the top and thinning a little
 *  toward the foot, the way a glass plate catches light. One gradient per
 *  series, sized to each bar it fills. */
export function BarGloss({ id, colors }: { id: string; colors: string[] }) {
  return (
    <defs>
      {colors.map((color, j) => (
        <linearGradient key={j} id={`${id}-${j}`} x1="0" x2="0" y1="0" y2="1">
          <stop
            offset="0%"
            stopColor={`color-mix(in srgb, ${color} 78%, white)`}
          />
          <stop offset="40%" stopColor={color} />
          <stop offset="100%" stopColor={color} stopOpacity={0.8} />
        </linearGradient>
      ))}
    </defs>
  );
}

/** The palette, once per dashboard. */
export function VizStyle() {
  return <style>{VIZ_STYLE}</style>;
}

export interface Series {
  label: string;
  color: string;
  /** Identity behind the label, for a legend that also filters the chart.
   *  Defaults to the label. */
  value?: string;
}

interface BarRow {
  key: string;
  values: number[];
}

export interface BarChartProps {
  labels: string[];
  series: Series[];
  /** values[dayIndex][seriesIndex] */
  values: number[][];
  mode: "stacked" | "grouped";
  height?: number;
  formatValue?: (n: number) => string;
  /** Axis ticks live in a 34px gutter, so a format that reads fine in the
   *  tooltip ($612.15) can overflow it. Defaults to `formatValue`. */
  formatTick?: (n: number) => string;
}

/** The numbers a chart raises under the pointer. Opaque, unlike the app's
 *  other popups: it floats directly over the densest, most colourful thing on
 *  the page, and a translucent surface there tints every row with the bars
 *  behind it. Placement belongs to the chart, which knows its own box. */
export function ChartTooltip({
  className,
  style,
  ref,
  children,
}: {
  className?: string;
  style?: React.CSSProperties;
  ref?: React.Ref<HTMLDivElement>;
  children: React.ReactNode;
}) {
  return (
    <div
      ref={ref}
      className={cn(
        "pointer-events-none absolute z-sticky rounded-popup [corner-shape:squircle] bg-popup",
        "px-3 py-2.5 [--smooth-ring-color:var(--popup-ring)] smooth-shadow-ring-md",
        className,
      )}
      style={style}
    >
      {children}
    </div>
  );
}

/** Stacked/grouped bar chart: hairline gridlines, clean ticks, 2px surface
 *  gaps between stacked segments, rounded ends, and a per-day readout. */
export function BarChart({
  labels,
  series,
  values,
  mode,
  height = 190,
  formatValue = fmt,
  formatTick,
}: BarChartProps) {
  const tickLabel = formatTick ?? formatValue;
  const gloss = useId();
  const stacked = mode === "stacked";

  const max = Math.max(
    1,
    ...values.map((day) =>
      stacked ? day.reduce((a, b) => a + b, 0) : Math.max(0, ...day),
    ),
  );
  const ticks = niceTicks(max);
  const scaleMax = ticks.length ? Math.max(max, ticks[ticks.length - 1]!) : max;
  const rows: BarRow[] = labels.map((key, i) => ({
    key,
    values: values[i] ?? [],
  }));
  const index = series.map((_, j) => j);
  // A stack is round at both ends however many colours it is made of; a
  // grouped bar is never wider than 10px, so it goes fully capsuled.
  const plans = stacked
    ? planStack(values, index, 1, true)
    : new Map(
        index.map((j) => [
          j,
          {
            capTop: values.map(() => true),
            capBottom: values.map(() => true),
            seam: values.map(() => 0),
          },
        ]),
      );

  return (
    <BarChartFrame
      responsive
      style={{ width: "100%", height }}
      data={rows}
      margin={CHART_MARGIN}
      barCategoryGap={stacked ? "28%" : "18%"}
      barGap={2}
    >
      <BarGloss id={gloss} colors={series.map((s) => s.color)} />
      {/* Dashed gridlines, solid baseline: the value lines are a reading
			    aid and stay out of the way, the zero line is the floor the bars
			    actually stand on. */}
      <CartesianGrid
        vertical={false}
        stroke="var(--border)"
        strokeDasharray="2 4"
      />
      <XAxis
        dataKey="key"
        tickFormatter={shortDate}
        tick={AXIS_TICK}
        axisLine={false}
        tickLine={false}
        tickMargin={8}
        interval="preserveStartEnd"
        minTickGap={16}
      />
      <YAxis
        domain={[0, scaleMax]}
        ticks={[0, ...ticks]}
        tickFormatter={(n: number) => (n === 0 ? "" : tickLabel(n))}
        tick={AXIS_TICK}
        axisLine={false}
        tickLine={false}
        width={34}
      />
      <ReferenceLine y={0} stroke="var(--border)" />
      <Tooltip
        cursor={<HoverBand />}
        position={{ y: 0 }}
        {...TOOLTIP_MOTION}
        content={(props: TooltipContentProps) => {
          const row = rows[Number(props.activeIndex)];
          if (!props.active || !row) return null;
          const shown = series
            .map((s, j) => ({ s, value: row.values[j] ?? 0 }))
            .filter(({ value }) => value > 0);
          if (!shown.length) return null;
          return (
            <Readout
              title={shortDate(row.key)}
              rows={shown.map(({ s, value }) => ({
                label: s.label,
                color: s.color,
                value: formatValue(value),
              }))}
            />
          );
        }}
      />
      {series.map((s, j) => {
        const plan = plans.get(j);
        const segment = plan ? (
          <BarSegment plan={plan} radius={stacked ? 8 : 5} />
        ) : undefined;
        return (
          <Bar
            key={s.value ?? s.label}
            dataKey={(row: BarRow) => row.values[j] ?? 0}
            name={s.label}
            stackId={stacked ? "stack" : undefined}
            maxBarSize={stacked ? 24 : 10}
            fill={`url(#${gloss}-${j})`}
            {...drawnWith(segment)}
            isAnimationActive="auto"
            animationDuration={600}
          />
        );
      })}
    </BarChartFrame>
  );
}

/** The chart's key, and its filter when the card hands it an `onSelect`.
 *  A legend already names every series and colors it, so isolating one is a
 *  press on the entry rather than a second control listing the same things.
 *  The pressed entry is the way back out, which is what its title says. */
export function Legend({
  series,
  selected = null,
  onSelect,
  filterLabel = "Filter",
  clearLabel = "Show all",
}: {
  series: Series[];
  selected?: string | null;
  onSelect?: (value: string) => void;
  /** Names the group of toggles, and each one's "show only X" title. */
  filterLabel?: string;
  clearLabel?: string;
}) {
  if (series.length < 2) return null;
  return (
    <div
      className={cn(
        "mb-3 flex flex-wrap gap-y-1",
        onSelect ? "-mx-1.5 gap-x-0.5" : "gap-x-3.5",
      )}
      role={onSelect ? "group" : undefined}
      aria-label={onSelect ? filterLabel : undefined}
    >
      {series.map((s) => {
        const value = s.value ?? s.label;
        const active = selected !== null && selected === value;
        // One series isolated leaves the rest as context, not as noise:
        // they stay readable, a step back in ink and dot.
        const muted = selected !== null && !active;
        const swatch = (
          <Dot
            tone="current"
            className={muted ? "opacity-40" : undefined}
            style={{ color: s.color }}
          />
        );
        if (!onSelect) {
          return (
            <span
              key={value}
              className="flex items-center gap-1.5 text-meta text-dim"
            >
              {swatch}
              {s.label}
            </span>
          );
        }
        return (
          <Button
            // ui-audit-keep: a legend key; its icon is the series' colour
            // dot, not a glyph, so the chip stays at the legend's size.
            key={value}
            variant="ghost"
            size="sm"
            icon={swatch}
            iconTone="full"
            aria-pressed={active}
            onClick={() => onSelect(value)}
            title={active ? clearLabel : `Show only ${s.label}`}
          >
            {s.label}
          </Button>
        );
      })}
    </div>
  );
}

export function ChartCard({
  title,
  subtitle,
  series,
  selected,
  onSelect,
  filterLabel,
  clearLabel,
  actions,
  children,
}: {
  title: string;
  subtitle?: string;
  series?: Series[];
  /** Pass both to make the legend filter the chart it labels. */
  selected?: string | null;
  onSelect?: (value: string) => void;
  filterLabel?: string;
  clearLabel?: string;
  /** A control that belongs to this chart, on the title's line. */
  actions?: React.ReactNode;
  children: React.ReactNode;
}) {
  const heading = (
    <h3 className="m-0 text-item-title font-semibold tracking-tight text-fg">
      {title}
    </h3>
  );
  return (
    <VizCard as="section" className="p-5">
      {actions ? (
        <div className="flex flex-wrap items-start justify-between gap-x-3 gap-y-2">
          {heading}
          {actions}
        </div>
      ) : (
        heading
      )}
      {subtitle && (
        <p className="m-0 mb-3 mt-1 text-supporting text-dim">{subtitle}</p>
      )}
      {series && (
        <Legend
          series={series}
          selected={selected}
          onSelect={onSelect}
          filterLabel={filterLabel}
          clearLabel={clearLabel}
        />
      )}
      {children}
    </VizCard>
  );
}

export function StatTile({
  label,
  value,
  unit,
  sub,
  delta,
  period,
}: {
  label: string;
  /** The period the figure is read from, when it is not the one the other
   *  tiles end on ("Nov" for a rate that skips a month still running). */
  period?: string;
  value: string;
  /** Rendered a step down from the figure, so "1.3K" reads and "h" annotates. */
  unit?: string;
  sub?: string;
  /** The change behind the figure, led by `sub` ("+4.5% vs Dec"). Green
   *  when it is good news, red when it is not, which is not always up:
   *  churn going up is bad. */
  delta?: { label: string; good: boolean | null };
}) {
  return (
    <VizCard className="px-5 py-4">
      <div className="truncate text-label font-medium text-dim">{label}</div>
      <div className="mt-1 text-stat font-semibold text-fg">
        {value}
        {unit && (
          <span className="ml-0.5 text-item-title font-medium text-dim">
            {unit}
          </span>
        )}
      </div>
      {/* A line of its own, so tiles of every width read the same. */}
      {period && (
        <div className="truncate text-meta font-medium text-dim">{period}</div>
      )}
      {(sub || delta) && (
        <div className="mt-1 line-clamp-2 text-meta text-faint">
          {delta && (
            <span
              className={cn(
                "font-medium tabular-nums",
                delta.good === true
                  ? "text-green"
                  : delta.good === false
                    ? "text-red"
                    : "text-dim",
              )}
            >
              {delta.label}
            </span>
          )}
          {delta && sub ? " " : null}
          {sub}
        </div>
      )}
    </VizCard>
  );
}
