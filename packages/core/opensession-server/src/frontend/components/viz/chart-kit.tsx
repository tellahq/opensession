/**
 * The chart kit the dashboards share (Analytics, ChartMogul): the validated
 * palette, stat tiles, chart cards with their legend, and hand-rolled SVG
 * charts with hover readouts. One look for every number the app draws, so a
 * new dashboard is composition, not a fresh chart style.
 */

import * as stylex from "@stylexjs/stylex";
import React, { useId, useState } from "react";
import { useElementWidth as useWidth } from "../../hooks/useElementWidth";
import {
  fmt,
  niceTicks,
  roundedBar,
  shortDate,
  capsuleRadius,
  STACK_GAP,
  VIZ_STYLE,
} from "../../lib/viz";
import { Button } from "../../ui/button";
import { Card, type CardStyles } from "../../ui/card";
import { Dot } from "../../ui/status";
import { sx, type Styles } from "../../ui/sx";
import {
  color,
  corner,
  layer,
  opacity,
  radius,
  shadow,
  space,
  text,
  tracking,
  weight,
} from "../../ui/tokens.stylex";
import { chartScale } from "../../lib/charts.stylex";

const truncate = {
  overflow: "hidden",
  textOverflow: "ellipsis",
  whiteSpace: "nowrap",
} as const;

const styles = stylex.create({
  vizCard: { minWidth: 0 },
  tooltip: {
    pointerEvents: "none",
    position: "absolute",
    zIndex: layer.sticky,
    borderRadius: radius.popup,
    ["cornerShape"]: corner.squircle,
    backgroundColor: color.popup,
    paddingInline: space.s12,
    paddingBlock: space.s10,
    boxShadow: shadow.ringMd,
    "--smooth-ring-color": color.popupRing,
  },
  plot: { position: "relative" },
  barTooltip: { top: space.s4, translate: chartScale.centerX },
  muted: { opacity: opacity.disabled },
  legend: {
    marginBottom: space.s12,
    display: "flex",
    flexWrap: "wrap",
    rowGap: space.s4,
    columnGap: space.s14,
  },
  /** A legend of buttons outdents by their padding, so the first dot
   *  lines up with the title, and sets them closer. */
  legendButtons: {
    marginInline: `calc(-1 * ${space.s6})`,
    columnGap: space.s2,
  },
  legendKey: {
    display: "flex",
    alignItems: "center",
    gap: space.s6,
    fontSize: text.meta,
    fontWeight: weight.regular,
    color: color.dim,
  },
  cardTitle: {
    margin: 0,
    fontSize: text.itemTitle,
    fontWeight: weight.strong,
    letterSpacing: tracking.tight,
    color: color.fg,
  },
  chartCard: { padding: space.s20 },
  cardHead: {
    display: "flex",
    flexWrap: "wrap",
    alignItems: "flex-start",
    justifyContent: "space-between",
    columnGap: space.s12,
    rowGap: space.s8,
  },
  cardSubtitle: {
    margin: 0,
    marginTop: space.s4,
    marginBottom: space.s12,
    fontSize: text.label,
    fontWeight: weight.regular,
    color: color.dim,
  },
  tile: { paddingInline: space.s20, paddingBlock: space.s16 },
  tileLabel: {
    ...truncate,
    fontSize: text.label,
    fontWeight: weight.medium,
    color: color.dim,
  },
  tileValue: {
    marginTop: space.s4,
    fontSize: text.stat,
    lineHeight: chartScale.statLine,
    letterSpacing: chartScale.statTracking,
    fontWeight: weight.strong,
    color: color.fg,
  },
  tileUnit: {
    marginLeft: space.s2,
    fontSize: text.itemTitle,
    fontWeight: weight.medium,
    color: color.dim,
  },
  tilePeriod: {
    ...truncate,
    fontSize: text.meta,
    fontWeight: weight.medium,
    color: color.dim,
  },
  tileSub: {
    marginTop: space.s4,
    overflow: "hidden",
    display: "-webkit-box",
    WebkitBoxOrient: "vertical",
    WebkitLineClamp: 2,
    fontSize: text.meta,
    fontWeight: weight.regular,
    color: color.faint,
  },
  delta: { fontWeight: weight.medium, fontVariantNumeric: "tabular-nums" },
  good: { color: color.green },
  bad: { color: color.red },
  neutral: { color: color.dim },
});

/** A chart's hover readout, shared by every chart in the kit: its date or
 *  title, then one row per reading. */
export const readoutStyles = stylex.create({
  title: {
    marginBottom: space.s4,
    fontSize: text.meta,
    fontWeight: weight.strong,
    color: color.fg,
  },
  row: {
    display: "flex",
    alignItems: "center",
    gap: space.s6,
    whiteSpace: "nowrap",
    fontSize: text.meta,
    fontWeight: weight.regular,
    lineHeight: chartScale.readoutLine,
  },
  label: { color: color.dim },
  labelStrong: { fontWeight: weight.medium, color: color.fg },
  value: {
    marginLeft: "auto",
    paddingLeft: space.s12,
    fontWeight: weight.medium,
    fontVariantNumeric: "tabular-nums",
    color: color.fg,
  },
  top: { top: space.s4 },
});

/** A dashboard's card: the raised plate, and under Glass the composer's
 *  material (a translucent paper with a sheen and a lit rim, see
 *  `[data-viz-card]` in styles/base-material.css), so the numbers sit in
 *  the same glass as the input that asks about them. */
export function VizCard({
  xstyle,
  ...props
}: Omit<React.ComponentProps<typeof Card>, "surface" | "xstyle"> & {
  xstyle?: CardStyles;
}) {
  return (
    <Card
      data-viz-card=""
      surface="raised"
      xstyle={[styles.vizCard, xstyle]}
      {...props}
    />
  );
}

/** A point's ring: the card's own fill, so a dot on its line still reads
 *  as a point. Glass names the fill it paints (`--viz-card-fill`). */
export const POINT_RING = "var(--viz-card-fill, var(--bg-raised))";

/** Each series' bar fill: its colour lit at the top, full through the
 *  middle and settling a touch deeper at the foot, the way a glossy bead
 *  catches light. One gradient per series, sized to each bar it fills. */
export function BarGloss({ id, colors }: { id: string; colors: string[] }) {
  return (
    <defs>
      {colors.map((color, j) => (
        <linearGradient key={j} id={`${id}-${j}`} x1="0" x2="0" y1="0" y2="1">
          <stop
            offset="0%"
            stopColor={`color-mix(in srgb, ${color} 72%, white)`}
          />
          <stop offset="45%" stopColor={color} />
          <stop
            offset="100%"
            stopColor={`color-mix(in srgb, ${color} 88%, black)`}
          />
        </linearGradient>
      ))}
    </defs>
  );
}

/** The groove a day's bar stands in: a faint capsule the full height of
 *  the plot, so a short day still reads as a column, and the one under the
 *  pointer lifts a step. */
export function BarTrack({
  x,
  y,
  width,
  height,
  hot,
}: {
  x: number;
  y: number;
  width: number;
  height: number;
  hot: boolean;
}) {
  return (
    <rect
      x={x}
      y={y}
      width={width}
      height={height}
      rx={width / 2}
      fill={hot ? "var(--hover-strong)" : "var(--hover)"}
      opacity={hot ? 1 : 0.4}
    />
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
  xstyle,
  style,
  ref,
  children,
}: {
  className?: string;
  /** Where it sits, merged after its own look. */
  xstyle?: Styles;
  style?: React.CSSProperties;
  ref?: React.Ref<HTMLDivElement>;
  children: React.ReactNode;
}) {
  return (
    <div ref={ref} {...sx([styles.tooltip, xstyle], className, style)}>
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
      {...stylex.props(styles.plot)}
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
        {labels.map((label, i) => {
          const x0 = gutter + i * band;
          const marks: React.ReactNode[] = [];
          // Stacked days are one capsule; a grouped day is a cluster, and
          // its groove spans the cluster.
          const barW =
            mode === "stacked"
              ? Math.max(3, Math.min(28, band * 0.8))
              : Math.max(3, Math.min(12, (band - 4) / series.length));
          const trackW =
            mode === "stacked"
              ? barW
              : Math.min(
                  band - 2,
                  barW * series.length + 2 * (series.length - 1),
                );
          marks.push(
            <BarTrack
              key="track"
              x={x0 + (band - trackW) / 2}
              y={6}
              width={trackW}
              height={plotH}
              hot={hover === i}
            />,
          );
          if (mode === "stacked") {
            const x = x0 + (band - barW) / 2;
            // Every segment is a capsule: a bar standing on square feet, or
            // cut into square slices, reads as a rectangle whatever its top
            // does.
            const r = capsuleRadius(barW);
            let yCursor = yOf(0);
            let topIdx = -1;
            for (let j = values[i].length - 1; j >= 0; j--)
              if (values[i][j] > 0) {
                topIdx = j;
                break;
              }
            values[i].forEach((v, j) => {
              if (v <= 0) return;
              const h = hOf(v);
              const y = yCursor - h;
              // A surface gap between touching segments (shaved off
              // every segment that has another stacked above it).
              const gap = j === topIdx ? 0 : Math.min(STACK_GAP, h);
              marks.push(
                <path
                  key={j}
                  d={roundedBar(x, y + gap, barW, Math.max(0, h - gap), r, r)}
                  fill={`url(#${gloss}-${j})`}
                />,
              );
              yCursor = y;
            });
          } else {
            const cluster = series.length;
            const x = x0 + (band - barW * cluster - 2 * (cluster - 1)) / 2;
            values[i].forEach((v, j) => {
              if (v <= 0) return;
              const h = hOf(v);
              // These are never wider than 12px, so both ends go fully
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
              <g opacity={hover === null || hover === i ? 1 : 0.35}>{marks}</g>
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
        <ChartTooltip xstyle={styles.barTooltip} style={{ left: tooltipLeft }}>
          <div {...stylex.props(readoutStyles.title)}>
            {shortDate(labels[hover])}
          </div>
          {tooltipRows.map((r) => (
            <div key={r.label} {...stylex.props(readoutStyles.row)}>
              <Dot tone="current" style={{ color: r.color }} />
              <span {...stylex.props(readoutStyles.label)}>{r.label}</span>
              <span {...stylex.props(readoutStyles.value)}>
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
      {...stylex.props(styles.legend, onSelect && styles.legendButtons)}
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
            xstyle={muted && styles.muted}
            style={{ color: s.color }}
          />
        );
        if (!onSelect) {
          return (
            <span key={value} {...stylex.props(styles.legendKey)}>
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
  const heading = <h3 {...stylex.props(styles.cardTitle)}>{title}</h3>;
  return (
    <VizCard as="section" xstyle={styles.chartCard}>
      {actions ? (
        <div {...stylex.props(styles.cardHead)}>
          {heading}
          {actions}
        </div>
      ) : (
        heading
      )}
      {subtitle && <p {...stylex.props(styles.cardSubtitle)}>{subtitle}</p>}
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
    <VizCard xstyle={styles.tile}>
      <div {...stylex.props(styles.tileLabel)}>{label}</div>
      <div {...stylex.props(styles.tileValue)}>
        {value}
        {unit && <span {...stylex.props(styles.tileUnit)}>{unit}</span>}
      </div>
      {/* A line of its own, so tiles of every width read the same. */}
      {period && <div {...stylex.props(styles.tilePeriod)}>{period}</div>}
      {(sub || delta) && (
        <div {...stylex.props(styles.tileSub)}>
          {delta && (
            <span
              {...stylex.props(
                styles.delta,
                delta.good === true
                  ? styles.good
                  : delta.good === false
                    ? styles.bad
                    : styles.neutral,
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
