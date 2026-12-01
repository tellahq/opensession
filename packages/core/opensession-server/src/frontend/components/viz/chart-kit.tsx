/**
 * The chart kit the dashboards share (Analytics, ChartMogul): the validated
 * palette, stat tiles, chart cards with their legend, and hand-rolled SVG
 * charts with hover readouts. One look for every number the app draws, so a
 * new dashboard is composition, not a fresh chart style.
 */

import React, { useId, useState } from "react";
import { useElementWidth as useWidth } from "../../hooks/useElementWidth";
import {
  fmt,
  niceTicks,
  roundedBar,
  shortDate,
  VIZ_STYLE,
} from "../../lib/viz";
import { Button } from "../../ui/button";
import { Card } from "../../ui/card";
import { cn } from "../../ui/cn";
import { Dot } from "../../ui/status";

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

/** A point's ring: the card's own fill, so a dot on its line still reads
 *  as a point. Glass names the fill it paints (`--viz-card-fill`). */
export const POINT_RING = "var(--viz-card-fill, var(--bg-raised))";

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
 *  gaps between stacked segments, rounded caps, and a per-day hover tooltip. */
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
  const [ref, width] = useWidth<HTMLDivElement>();
  const [hover, setHover] = useState<number | null>(null);
  const gloss = useId();

  const gutter = 34;
  const bottom = 18;
  const plotH = height - bottom - 6;
  const plotW = Math.max(0, width - gutter - 4);
  const n = labels.length;
  const band = n > 0 ? plotW / n : 0;

  const max = Math.max(
    1,
    ...values.map((day) =>
      mode === "stacked" ? day.reduce((a, b) => a + b, 0) : Math.max(0, ...day),
    ),
  );
  const ticks = niceTicks(max);
  const scaleMax = ticks.length ? Math.max(max, ticks[ticks.length - 1]) : max;
  const yOf = (v: number) => 6 + plotH - (v / scaleMax) * plotH;
  const hOf = (v: number) => (v / scaleMax) * plotH;

  const labelEvery = Math.max(
    1,
    Math.ceil(n / Math.max(2, Math.floor(plotW / 56))),
  );

  if (width === 0) return <div ref={ref} style={{ height }} />;

  const tooltipRows =
    hover === null
      ? []
      : series
          .map((s, j) => ({ ...s, value: values[hover][j] }))
          .filter((r) => r.value > 0);
  // Clamp the tooltip inside the container; flip to the left half past midway.
  const tooltipLeft =
    hover === null
      ? 0
      : Math.min(Math.max(gutter + hover * band + band / 2, 70), width - 90);

  return (
    <div
      ref={ref}
      className="relative"
      style={{ height }}
      onMouseLeave={() => setHover(null)}
    >
      <svg width={width} height={height} role="img">
        <BarGloss id={gloss} colors={series.map((s) => s.color)} />
        {ticks.map((t) => (
          <g key={t}>
            {/* Dashed gridlines, solid baseline: the value lines are a
						    reading aid and stay out of the way, the zero line is the
						    floor the bars actually stand on. */}
            <line
              x1={gutter}
              x2={width}
              y1={yOf(t)}
              y2={yOf(t)}
              stroke="var(--border)"
              strokeWidth={1}
              strokeDasharray="2 4"
            />
            <text
              x={gutter - 8}
              y={yOf(t) + 3}
              textAnchor="end"
              fontSize={10}
              fill="var(--text-faint)"
            >
              {tickLabel(t)}
            </text>
          </g>
        ))}
        <line
          x1={gutter}
          x2={width}
          y1={yOf(0)}
          y2={yOf(0)}
          stroke="var(--border)"
          strokeWidth={1}
        />
        {hover !== null && band > 0 && (
          <rect
            x={gutter + hover * band}
            y={6}
            width={band}
            height={plotH}
            rx={6}
            fill="var(--hover)"
          />
        )}
        {labels.map((label, i) => {
          const x0 = gutter + i * band;
          const marks: React.ReactNode[] = [];
          if (mode === "stacked") {
            const barW = Math.max(2, Math.min(24, band * 0.72));
            const x = x0 + (band - barW) / 2;
            // Round both ends of the stack, not just its cap: a bar standing
            // on square feet reads as a rectangle whatever its top does.
            const r = Math.min(barW / 2, 8);
            let yCursor = yOf(0);
            let topIdx = -1;
            let botIdx = -1;
            for (let j = values[i].length - 1; j >= 0; j--)
              if (values[i][j] > 0) {
                topIdx = j;
                break;
              }
            for (let j = 0; j < values[i].length; j++)
              if (values[i][j] > 0) {
                botIdx = j;
                break;
              }
            values[i].forEach((v, j) => {
              if (v <= 0) return;
              const h = hOf(v);
              const y = yCursor - h;
              // 2px surface gap between touching segments (shaved off
              // every segment that has another stacked above it).
              const gap = j === topIdx ? 0 : Math.min(2, h);
              marks.push(
                <path
                  key={j}
                  d={roundedBar(
                    x,
                    y + gap,
                    barW,
                    Math.max(0, h - gap),
                    j === topIdx ? r : 0,
                    j === botIdx ? r : 0,
                  )}
                  fill={`url(#${gloss}-${j})`}
                />,
              );
              yCursor = y;
            });
          } else {
            const cluster = series.length;
            const barW = Math.max(2, Math.min(10, (band - 4) / cluster));
            const x = x0 + (band - barW * cluster - 2 * (cluster - 1)) / 2;
            values[i].forEach((v, j) => {
              if (v <= 0) return;
              const h = hOf(v);
              // These are never wider than 10px, so both ends go fully
              // capsuled: at this width anything less reads as a rectangle.
              marks.push(
                <path
                  key={j}
                  d={roundedBar(
                    x + j * (barW + 2),
                    yOf(0) - h,
                    barW,
                    h,
                    barW / 2,
                    barW / 2,
                  )}
                  fill={`url(#${gloss}-${j})`}
                />,
              );
            });
          }
          return (
            <g key={label}>
              {/* Hovering a day pushes every other day back instead of just
							    marking the one. The read is "this day against the month",
							    and dimming carries that better than a highlight does. */}
              <g opacity={hover === null || hover === i ? 1 : 0.28}>{marks}</g>
              {i % labelEvery === 0 && (
                <text
                  x={x0 + band / 2}
                  y={height - 4}
                  textAnchor="middle"
                  fontSize={10}
                  fill="var(--text-faint)"
                >
                  {shortDate(label)}
                </text>
              )}
              <rect
                x={x0}
                y={0}
                width={band}
                height={height}
                fill="transparent"
                onMouseEnter={() => setHover(i)}
                onClick={() => setHover(i)}
              />
            </g>
          );
        })}
      </svg>
      {hover !== null && tooltipRows.length > 0 && (
        <ChartTooltip
          className="top-1 -translate-x-1/2"
          style={{ left: tooltipLeft }}
        >
          <div className="mb-1 text-meta font-semibold text-fg">
            {shortDate(labels[hover])}
          </div>
          {tooltipRows.map((r) => (
            <div
              key={r.label}
              className="flex items-center gap-1.5 whitespace-nowrap text-meta leading-4.5"
            >
              <Dot tone="current" style={{ color: r.color }} />
              <span className="text-dim">{r.label}</span>
              <span className="ml-auto pl-3 font-medium tabular-nums text-fg">
                {formatValue(r.value)}
              </span>
            </div>
          ))}
        </ChartTooltip>
      )}
    </div>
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
