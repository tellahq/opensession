/**
 * The chart kit the dashboards share (Analytics, ChartMogul): the validated
 * palette, stat tiles, chart cards with their legend, and the charts, drawn
 * on Recharts with one readout, one dot and one bar segment between them.
 * One look for every number the app draws, so a new dashboard is
 * composition, not a fresh chart style.
 */

import * as stylex from "@stylexjs/stylex";
import React, { useId } from "react";
import {
  Bar,
  BarChart as BarChartFrame,
  CartesianGrid,
  ReferenceLine,
  Tooltip,
  useIsTooltipActive,
  XAxis,
  YAxis,
  type TooltipContentProps,
} from "recharts";
import {
  AXIS_TICK,
  capsuleRadius,
  CHART_MARGIN,
  chartBox,
  drawnWith,
  fmt,
  niceTicks,
  planStack,
  POINT_RING,
  roundedBar,
  shortDate,
  TOOLTIP_MOTION,
  VIZ_STYLE,
  type SegmentPlan,
} from "../../lib/viz";
import { Button } from "../../ui/button";
import { Card, type CardStyles } from "../../ui/card";
import { statGroupMarker } from "../../ui/markers.stylex";
import { SkeletonBar } from "../../ui/state";
import { Dot } from "../../ui/status";
import { sx, type Styles } from "../../ui/sx";
import {
  color,
  corner,
  layer,
  media,
  motion,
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
  // Recharts places the readout; it sits in the flow of Recharts' wrapper.
  placed: { position: "relative" },
  readoutHead: {
    display: "flex",
    alignItems: "baseline",
    gap: space.s6,
  },
  readoutNote: {
    fontSize: text.meta,
    fontWeight: weight.regular,
    color: color.faint,
  },
  readoutHint: {
    marginTop: space.s6,
    fontSize: text.meta,
    fontWeight: weight.regular,
    color: color.faint,
  },
  readoutLone: { marginBottom: 0 },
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
  // A column, so the chart under the heading takes the height the card is
  // given: a card stretched to match its row's taller neighbour is filled
  // by its chart, not left with an empty foot.
  chartCard: {
    padding: space.s20,
    display: "flex",
    flexDirection: "column",
  },
  cardBody: {
    display: "flex",
    flexDirection: "column",
    flexGrow: 1,
    minHeight: 0,
  },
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
  tile: {
    position: "relative",
    paddingInline: space.s20,
    paddingBlock: space.s16,
  },
  /** A wash over the whole tile while the row of tiles it sits in (marked
   *  with `statGroupMarker`) is under the pointer, so a row that is one
   *  action answers as one. Over the fill, so it reads on any material. */
  tileWash: {
    pointerEvents: "none",
    position: "absolute",
    inset: 0,
    borderRadius: "inherit",
    ["cornerShape"]: corner.squircle,
    backgroundColor: {
      default: color.transparent,
      [stylex.when.ancestor(":hover", statGroupMarker)]: {
        default: color.transparent,
        [media.hover]: color.hover,
      },
    },
    transitionProperty: "background-color",
    transitionDuration: motion.micro,
    transitionTimingFunction: motion.ease,
  },
  tileLabel: {
    display: "flex",
    minWidth: 0,
    alignItems: "center",
    justifyContent: "space-between",
    gap: space.s8,
    fontSize: text.label,
    fontWeight: weight.medium,
    color: color.dim,
  },
  tileLabelText: truncate,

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

interface BarRow {
  key: string;
  values: number[];
}

/** Stacked/grouped bar chart: hairline gridlines, clean ticks, every
 *  segment its own capsule in a groove, and a per-day readout. */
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
  const plans = stacked
    ? planStack(
        values,
        series.map((_, j) => j),
        1,
      )
    : new Map<number, SegmentPlan>();

  return (
    <BarChartFrame
      responsive
      style={chartBox(height)}
      data={rows}
      margin={CHART_MARGIN}
      barCategoryGap={stacked ? "20%" : "14%"}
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
        interval="equidistantPreserveStart"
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
        cursor={false}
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
      {series.map((s, j) => (
        <Bar
          key={s.value ?? s.label}
          dataKey={(row: BarRow) => row.values[j] ?? 0}
          name={s.label}
          stackId={stacked ? "stack" : undefined}
          maxBarSize={stacked ? 28 : 12}
          fill={`url(#${gloss}-${j})`}
          // A stack stands in one groove; each grouped bar in its own.
          background={!stacked || j === 0 ? <Groove /> : false}
          {...drawnWith(<BarSegment plan={plans.get(j)} />)}
          isAnimationActive="auto"
          animationDuration={600}
        />
      ))}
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
      <div {...stylex.props(styles.cardBody)}>{children}</div>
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
  indicator,
  loading,
}: {
  label: string;
  /** The period the figure is read from, when it is not the one the other
   *  tiles end on ("Nov" for a rate that skips a month still running). */
  period?: string;
  value?: string;
  /** Rendered a step down from the figure, so "1.3K" reads and "h" annotates. */
  unit?: string;
  sub?: React.ReactNode;
  /** The change behind the figure, led by `sub` ("+4.5% vs Dec"). Green
   *  when it is good news, red when it is not, which is not always up:
   *  churn going up is bad. */
  delta?: { label: string; good: boolean | null };
  /** A live mark at the label's far end (a pulsing dot for work running). */
  indicator?: React.ReactNode;
  /** The figure has not arrived: the label stays and the figure and its
   *  line are ghosts, so the number lands in place. */
  loading?: boolean;
}) {
  return (
    <VizCard xstyle={styles.tile}>
      <span aria-hidden {...stylex.props(styles.tileWash)} />
      <div {...stylex.props(styles.tileLabel)}>
        <span {...stylex.props(styles.tileLabelText)}>{label}</span>
        {indicator}
      </div>
      {loading ? (
        <>
          <SkeletonBar width="44%" line="figure" />
          <SkeletonBar width="62%" line="supporting" />
        </>
      ) : (
        <>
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
        </>
      )}
    </VizCard>
  );
}

export interface ReadoutRow {
  label: string;
  color: string;
  value: string;
  strong?: boolean;
}

/** The numbers a chart raises under the pointer, on the kit's opaque
 *  tooltip: a title, one row per reading, and what the pointer can do. */
export function Readout({
  title,
  rows,
  note,
  hint,
}: {
  title: string;
  rows: ReadoutRow[];
  /** A faint word after the title ("so far"). */
  note?: string;
  /** What the pointer can do here, in the faintest ink at the foot. */
  hint?: string;
}) {
  return (
    <ChartTooltip xstyle={styles.placed}>
      <div
        {...stylex.props(
          readoutStyles.title,
          styles.readoutHead,
          rows.length === 0 && !hint && styles.readoutLone,
        )}
      >
        <span>{title}</span>
        {note && <span {...stylex.props(styles.readoutNote)}>{note}</span>}
      </div>
      {rows.map((row) => (
        <div key={row.label} {...stylex.props(readoutStyles.row)}>
          <Dot tone="current" style={{ color: row.color }} />
          <span
            {...stylex.props(
              row.strong ? readoutStyles.labelStrong : readoutStyles.label,
            )}
          >
            {row.label}
          </span>
          <span {...stylex.props(readoutStyles.value)}>{row.value}</span>
        </div>
      ))}
      {hint && <div {...stylex.props(styles.readoutHint)}>{hint}</div>}
    </ChartTooltip>
  );
}

/** The reading a line raises: its point, ringed in the card's fill, in a
 *  soft halo of its own colour so it reads as lit, not stamped. */
export function ActiveDot({
  cx,
  cy,
  color: fill,
}: {
  cx?: number;
  cy?: number;
  color: string;
}) {
  if (cx === undefined || cy === undefined) return null;
  return (
    <g>
      <circle cx={cx} cy={cy} r={10} fill={fill} fillOpacity={0.14} />
      <circle
        cx={cx}
        cy={cy}
        r={4.5}
        fill={fill}
        stroke={POINT_RING}
        strokeWidth={2}
      />
    </g>
  );
}

/** The groove a bucket's bar stands in, as Recharts' bar background: the
 *  bar's width, the plot's height, lifted under the pointer. */
export function Groove({
  x = 0,
  y = 0,
  width = 0,
  height = 0,
  isActive = false,
}: {
  x?: number;
  y?: number;
  width?: number;
  height?: number;
  isActive?: boolean;
}) {
  if (width <= 0 || height <= 0) return null;
  return <BarTrack x={x} y={y} width={width} height={height} hot={isActive} />;
}

/**
 * One segment of a bar: its own capsule, parted from the next one out by
 * `STACK_GAP`, so a bucket's mix reads as a stack of soft pieces. While any
 * bucket is raised the others step back, so the read is "this one against
 * the rest".
 */
export function BarSegment({
  x = 0,
  y = 0,
  width = 0,
  height = 0,
  index = 0,
  isActive = false,
  fill,
  plan,
  fadedIndex = -1,
}: {
  x?: number;
  y?: number;
  width?: number;
  height?: number;
  index?: number;
  isActive?: boolean;
  fill?: string;
  plan?: SegmentPlan;
  /** The bucket drawn at half strength: one still filling. */
  fadedIndex?: number;
}) {
  const raised = useIsTooltipActive();
  // Recharts gives a bar below zero a negative height.
  let top = Math.min(y, y + height);
  let h = Math.abs(height);
  if (h <= 0 || width <= 0) return null;
  const seam = plan?.seam[index] ?? 0;
  const cut = Math.min(Math.abs(seam), h);
  if (seam > 0) top += cut;
  h -= cut;
  const r = capsuleRadius(width);
  const opacity = raised && !isActive ? 0.35 : index === fadedIndex ? 0.5 : 1;
  return (
    <path
      d={roundedBar(x, top, width, h, r, r)}
      fill={fill}
      opacity={opacity}
      style={{ transition: "opacity 160ms ease" }}
    />
  );
}
