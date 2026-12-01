/**
 * The pieces every chart in the kit draws with, on top of Recharts: the
 * readout under the pointer, the dot a line raises, the band a bar chart
 * raises, and the bar segment with its rounded ends and seams. One look for
 * all of them, so a line and a bar hovered side by side read as one tool.
 */

import { useIsTooltipActive } from "recharts";
import { POINT_RING, roundedBar, type SegmentPlan } from "../../lib/viz";
import { cn } from "../../ui/cn";
import { Dot } from "../../ui/status";

export interface ReadoutRow {
  label: string;
  color: string;
  value: string;
  strong?: boolean;
}

/** The numbers a chart raises under the pointer. Opaque, unlike the app's
 *  other popups: it floats over the densest, most colourful thing on the
 *  page, and a translucent surface there tints every row with the marks
 *  behind it. Recharts places it; this is only its face. */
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
    <div
      className={cn(
        "pointer-events-none min-w-36 rounded-popup [corner-shape:squircle] bg-popup",
        "px-3 py-2.5 [--smooth-ring-color:var(--popup-ring)] smooth-shadow-ring-md",
      )}
    >
      <div
        className={cn(
          "flex items-baseline gap-1.5 text-meta",
          rows.length > 0 && "mb-1",
        )}
      >
        <span className="font-semibold text-fg">{title}</span>
        {note && <span className="text-faint">{note}</span>}
      </div>
      {rows.map((row) => (
        <div
          key={row.label}
          className="flex items-center gap-1.5 whitespace-nowrap text-meta leading-4.5"
        >
          <Dot tone="current" style={{ color: row.color }} />
          <span className={row.strong ? "font-medium text-fg" : "text-dim"}>
            {row.label}
          </span>
          <span className="ml-auto pl-3 font-medium tabular-nums text-fg">
            {row.value}
          </span>
        </div>
      ))}
      {hint && <div className="mt-1.5 text-meta text-faint">{hint}</div>}
    </div>
  );
}

/** The reading a line raises: its point, ringed in the card's fill, in a
 *  soft halo of its own colour so it reads as lit, not stamped. */
export function ActiveDot({
  cx,
  cy,
  color,
}: {
  cx?: number;
  cy?: number;
  color: string;
}) {
  if (cx === undefined || cy === undefined) return null;
  return (
    <g>
      <circle cx={cx} cy={cy} r={10} fill={color} fillOpacity={0.14} />
      <circle
        cx={cx}
        cy={cy}
        r={4.5}
        fill={color}
        stroke={POINT_RING}
        strokeWidth={2}
      />
    </g>
  );
}

/** The column a bar chart raises: a hover wash the width of the bucket,
 *  rounded like a control. Recharts hands it the band's box. */
export function HoverBand({
  x = 0,
  y = 0,
  width = 0,
  height = 0,
}: {
  x?: number;
  y?: number;
  width?: number;
  height?: number;
}) {
  return (
    <rect
      x={x}
      y={y - 2}
      width={width}
      height={height + 4}
      rx={6}
      fill="var(--hover)"
    />
  );
}

/**
 * One segment of a stacked or grouped bar. The segment on the outside of
 * its stack carries the rounded end, an inner one gives up 2px where it
 * meets the next so the stack reads as parts, and while any bucket is
 * raised the others step back, so the read is "this one against the rest".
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
  radius = 6,
  fadedIndex = -1,
}: {
  x?: number;
  y?: number;
  width?: number;
  height?: number;
  index?: number;
  isActive?: boolean;
  fill?: string;
  plan: SegmentPlan;
  radius?: number;
  /** The bucket drawn at half strength: one still filling. */
  fadedIndex?: number;
}) {
  const raised = useIsTooltipActive();
  // Recharts gives a bar below zero a negative height.
  let top = Math.min(y, y + height);
  let h = Math.abs(height);
  if (h <= 0 || width <= 0) return null;
  const seam = plan.seam[index] ?? 0;
  const cut = Math.min(Math.abs(seam), h);
  if (seam > 0) top += cut;
  h -= cut;
  const r = Math.min(radius, width / 2);
  const opacity = raised && !isActive ? 0.28 : index === fadedIndex ? 0.5 : 1;
  return (
    <path
      d={roundedBar(
        x,
        top,
        width,
        h,
        plan.capTop[index] ? r : 0,
        plan.capBottom[index] ? r : 0,
      )}
      fill={fill}
      opacity={opacity}
      style={{ transition: "opacity 160ms ease" }}
    />
  );
}
