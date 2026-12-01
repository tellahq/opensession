/**
 * Two more charts for the kit, drawn like its bar chart: hairline dashed
 * gridlines over a solid floor, faint 10px ticks, a hover column that
 * dims the rest, and the same opaque readout.
 *
 * - `LineChart`: a value over time (MRR, customers, a rate), with an optional
 *   wash under the first line. Its scale fits the data rather than starting at
 *   zero: a business growing 4% a quarter is a flat line on a zero baseline,
 *   and the trend is what the card is for.
 * - `MovementChart`: flows that add and subtract (new business up, churn
 *   down), stacked either side of a zero line, with the net as a dot.
 */

import * as stylex from "@stylexjs/stylex";
import React, { useId, useState } from "react";
import { Dot } from "../../ui/status";
import { useElementWidth as useWidth } from "../../hooks/useElementWidth";
import {
  fmt,
  niceRange,
  roundedBar,
  shortDate,
  smoothPath,
  capsuleRadius,
  STACK_GAP,
} from "../../lib/viz";
import {
  BarGloss,
  BarTrack,
  ChartTooltip,
  POINT_RING,
  readoutStyles,
  type Series,
} from "./chart-kit";

const styles = stylex.create({
  plot: { position: "relative" },
});

const TOP = 8;
const BOTTOM = 18;

/** The gutter the widest tick label needs, at the ticks' 10px. */
function gutterFor(labels: string[]): number {
  const longest = Math.max(0, ...labels.map((label) => label.length));
  return Math.max(30, Math.round(longest * 6.2) + 12);
}

function labelStep(n: number, plotW: number): number {
  return Math.max(1, Math.ceil(n / Math.max(2, Math.floor(plotW / 64))));
}

interface ReadoutRow {
  label: string;
  color: string;
  value: string;
  strong?: boolean;
}

/** The readout sits beside the reading it raises, on whichever side has
 *  more room, rather than on top of it: a stack of five flows is exactly
 *  the bar a person is trying to read. */
function Readout({
  title,
  rows,
  x,
  width,
  gap = 14,
}: {
  title: string;
  rows: ReadoutRow[];
  /** The hovered reading's x within the chart. */
  x: number;
  width: number;
  /** Clearance from that x, so a bar's own width stays visible. */
  gap?: number;
}) {
  const right = x < width / 2;
  return (
    <ChartTooltip
      xstyle={readoutStyles.top}
      style={right ? { left: x + gap } : { right: width - x + gap }}
    >
      <div {...stylex.props(readoutStyles.title)}>{title}</div>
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
    </ChartTooltip>
  );
}

function Grid({
  ticks,
  yOf,
  gutter,
  width,
  floor,
  format,
}: {
  ticks: number[];
  yOf: (v: number) => number;
  gutter: number;
  width: number;
  floor: number;
  format: (n: number) => string;
}) {
  return (
    <>
      {ticks.map((t) => (
        <g key={t}>
          {t !== floor && (
            <line
              x1={gutter}
              x2={width}
              y1={yOf(t)}
              y2={yOf(t)}
              stroke="var(--border)"
              strokeWidth={1}
              strokeDasharray="2 4"
            />
          )}
          <text
            x={gutter - 8}
            y={yOf(t) + 3}
            textAnchor="end"
            fontSize={10}
            fill="var(--text-faint)"
          >
            {format(t)}
          </text>
        </g>
      ))}
      <line
        x1={gutter}
        x2={width}
        y1={yOf(floor)}
        y2={yOf(floor)}
        stroke="var(--border)"
        strokeWidth={1}
      />
    </>
  );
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
  formatValue?: (n: number) => string;
  formatTick?: (n: number) => string;
  formatLabel?: (label: string) => string;
  /** The readout's heading for a point. Defaults to its axis label. */
  formatTitle?: (label: string) => string;
}

export function LineChart({
  label: name,
  labels,
  series,
  values,
  height = 190,
  area = false,
  zero = false,
  formatValue = fmt,
  formatTick,
  formatLabel = shortDate,
  formatTitle = formatLabel,
}: LineChartProps) {
  const tickLabel = formatTick ?? formatValue;
  const [ref, width] = useWidth<HTMLDivElement>();
  const [hover, setHover] = useState<number | null>(null);
  const gradientId = useId();

  const all = values.flat().filter((v) => Number.isFinite(v));
  const dataMin = all.length ? Math.min(...all) : 0;
  const dataMax = all.length ? Math.max(...all) : 1;
  const { lo, hi, ticks } = niceRange(
    zero ? Math.min(0, dataMin) : dataMin - (dataMax - dataMin) * 0.08,
    dataMax,
    3,
  );
  const gutter = gutterFor(ticks.map(tickLabel));
  const n = labels.length;
  const plotH = height - BOTTOM - TOP;
  // A point sits at each end of the plot rather than in a bar's band: a
  // line's first and last values are its two most important readings.
  const plotW = Math.max(0, width - gutter - 8);
  const xOf = (i: number) =>
    gutter + 4 + (n > 1 ? (i / (n - 1)) * plotW : plotW / 2);
  const yOf = (v: number) => TOP + plotH - ((v - lo) / (hi - lo || 1)) * plotH;

  if (width === 0) return <div ref={ref} style={{ height }} />;

  const every = labelStep(n, plotW);
  // Monotone curves: soft through every reading without overshooting one,
  // so a smooth line still never draws a value that was not there.
  const pathOf = (j: number) =>
    smoothPath(values.map((row, i) => [xOf(i), yOf(row[j] ?? 0)]));
  const first = series[0];
  const areaPath =
    area && first && n > 1
      ? `${pathOf(0)} L${xOf(n - 1)},${yOf(lo)} L${xOf(0)},${yOf(lo)} Z`
      : null;

  const pick = (event: React.PointerEvent<SVGRectElement>) => {
    const box = event.currentTarget.getBoundingClientRect();
    const x = event.clientX - box.left;
    const i = n > 1 ? Math.round((x / box.width) * (n - 1)) : 0;
    setHover(Math.max(0, Math.min(n - 1, i)));
  };

  return (
    <div
      ref={ref}
      {...stylex.props(styles.plot)}
      style={{ height }}
      onMouseLeave={() => setHover(null)}
    >
      <svg width={width} height={height} role="img" aria-label={name}>
        {first && (
          <defs>
            <linearGradient id={gradientId} x1="0" x2="0" y1="0" y2="1">
              <stop offset="0%" stopColor={first.color} stopOpacity={0.34} />
              <stop offset="60%" stopColor={first.color} stopOpacity={0.1} />
              <stop offset="100%" stopColor={first.color} stopOpacity={0} />
            </linearGradient>
          </defs>
        )}
        <Grid
          ticks={ticks}
          yOf={yOf}
          gutter={gutter}
          width={width}
          floor={lo}
          format={tickLabel}
        />
        {areaPath && <path d={areaPath} fill={`url(#${gradientId})`} />}
        {hover !== null && (
          <line
            x1={xOf(hover)}
            x2={xOf(hover)}
            y1={TOP}
            y2={TOP + plotH}
            stroke="var(--border)"
            strokeWidth={1}
          />
        )}
        {series.map((s, j) => (
          <path
            key={s.label}
            d={pathOf(j)}
            fill="none"
            stroke={s.color}
            strokeWidth={2.5}
            strokeLinejoin="round"
            strokeLinecap="round"
            // The line glows faintly in its own colour, lit like the
            // glass it sits in rather than drawn on paper.
            style={{
              filter: `drop-shadow(0 3px 6px color-mix(in srgb, ${s.color} 35%, transparent))`,
            }}
          />
        ))}
        {/* Where each line stands now, at rest; under the pointer, the
				    reading being raised. Ringed in the card's own fill so a dot
				    sitting on its line still reads as a point. */}
        {series.map((s, j) => {
          const i = hover ?? n - 1;
          const row = values[i];
          if (!row || n === 0) return null;
          return (
            <circle
              key={s.label}
              cx={xOf(i)}
              cy={yOf(row[j] ?? 0)}
              r={hover === null ? 3 : 4}
              fill={s.color}
              stroke={POINT_RING}
              strokeWidth={2}
            />
          );
        })}
        {labels.map((label, i) =>
          i % every === 0 ? (
            <text
              key={label}
              x={xOf(i)}
              y={height - 4}
              textAnchor={
                i === 0 ? "start" : xOf(i) > width - 28 ? "end" : "middle"
              }
              fontSize={10}
              fill="var(--text-faint)"
            >
              {formatLabel(label)}
            </text>
          ) : null,
        )}
        <rect
          x={gutter}
          y={0}
          width={Math.max(0, width - gutter)}
          height={height}
          fill="transparent"
          onPointerMove={pick}
          onPointerDown={pick}
        />
      </svg>
      {hover !== null && values[hover] && (
        <Readout
          title={formatTitle(labels[hover]!)}
          x={xOf(hover)}
          width={width}
          rows={series.map((s, j) => ({
            label: s.label,
            color: s.color,
            value: formatValue(values[hover][j] ?? 0),
          }))}
        />
      )}
    </div>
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
  height?: number;
  formatValue?: (n: number) => string;
  formatTick?: (n: number) => string;
  formatLabel?: (label: string) => string;
  formatTitle?: (label: string) => string;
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
  height = 220,
  formatValue = fmt,
  formatTick,
  formatLabel = shortDate,
  formatTitle = formatLabel,
}: MovementChartProps) {
  const tickLabel = formatTick ?? formatValue;
  const [ref, width] = useWidth<HTMLDivElement>();
  const [hover, setHover] = useState<number | null>(null);
  const gloss = useId();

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
  const gutter = gutterFor(ticks.map(tickLabel));
  const n = labels.length;
  const plotH = height - BOTTOM - TOP;
  const plotW = Math.max(0, width - gutter - 4);
  const band = n > 0 ? plotW / n : 0;
  const yOf = (v: number) => TOP + plotH - ((v - lo) / (hi - lo || 1)) * plotH;

  if (width === 0) return <div ref={ref} style={{ height }} />;

  const every = labelStep(n, plotW);
  const barW = Math.max(3, Math.min(28, band * 0.66));
  const r = capsuleRadius(barW);
  const all = [...gains, ...losses];

  return (
    <div
      ref={ref}
      {...stylex.props(styles.plot)}
      style={{ height }}
      onMouseLeave={() => setHover(null)}
    >
      <svg width={width} height={height} role="img" aria-label={name}>
        <BarGloss id={gloss} colors={all.map((s) => s.color)} />
        <Grid
          ticks={ticks}
          yOf={yOf}
          gutter={gutter}
          width={width}
          floor={0}
          format={tickLabel}
        />
        {labels.map((label, i) => {
          const x = gutter + i * band + (band - barW) / 2;
          const row = values[i] ?? [];
          const marks: React.ReactNode[] = [];
          // Up: bottom segment first, the cap on the last non-zero one.
          const stack = (from: number, to: number, sign: 1 | -1) => {
            const idx: number[] = [];
            for (let j = from; j < to; j++)
              if ((row[j] ?? 0) * sign > 0) idx.push(j);
            let cursor = 0;
            idx.forEach((j, k) => {
              const v = row[j]!;
              const a = yOf(cursor);
              const b = yOf(cursor + v);
              cursor += v;
              const top = Math.min(a, b);
              const h = Math.abs(b - a);
              const outer = k === idx.length - 1;
              // A gap where one segment meets the next, shaved off the
              // inner one, as the stacked bars do.
              const gap = outer ? 0 : Math.min(STACK_GAP, h);
              marks.push(
                <path
                  key={j}
                  d={roundedBar(
                    x,
                    sign > 0 ? top + gap : top,
                    barW,
                    Math.max(0, h - gap),
                    r,
                    r,
                  )}
                  fill={`url(#${gloss}-${j})`}
                />,
              );
            });
          };
          stack(0, gains.length, 1);
          stack(gains.length, all.length, -1);
          const dim = hover !== null && hover !== i;
          const unfinished = lastInProgress && i === n - 1;
          return (
            <g key={label}>
              <g opacity={dim ? 0.35 : unfinished ? 0.5 : 1}>
                <BarTrack
                  x={x}
                  y={TOP}
                  width={barW}
                  height={plotH}
                  hot={hover === i}
                />
                {marks}
                {/* A bucket where nothing moved has no net to mark. */}
                {marks.length > 0 && (
                  <circle
                    cx={x + barW / 2}
                    cy={yOf(net[i] ?? 0)}
                    r={3.5}
                    fill={netColor}
                    stroke={POINT_RING}
                    strokeWidth={2}
                  />
                )}
              </g>
              {i % every === 0 && (
                <text
                  x={gutter + i * band + band / 2}
                  y={height - 4}
                  textAnchor="middle"
                  fontSize={10}
                  fill="var(--text-faint)"
                >
                  {formatLabel(label)}
                </text>
              )}
              <rect
                x={gutter + i * band}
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
      {hover !== null && values[hover] && (
        <Readout
          title={`${formatTitle(labels[hover]!)}${
            lastInProgress && hover === n - 1 ? " so far" : ""
          }`}
          x={gutter + hover * band + band / 2}
          width={width}
          gap={band / 2 + 4}
          rows={[
            ...all
              .map((s, j) => ({
                label: s.label,
                color: s.color,
                raw: values[hover]![j] ?? 0,
              }))
              .filter((row) => row.raw !== 0)
              .map((row) => ({
                label: row.label,
                color: row.color,
                value: formatValue(row.raw),
              })),
            {
              label: "Net",
              color: netColor,
              value: formatValue(net[hover] ?? 0),
              strong: true,
            },
          ]}
        />
      )}
    </div>
  );
}
