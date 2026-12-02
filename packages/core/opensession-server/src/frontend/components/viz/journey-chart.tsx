import * as stylex from "@stylexjs/stylex";
import { useElementWidth } from "../../hooks/useElementWidth";
import { mcpAnalyticsScale } from "../../lib/mcp-analytics.stylex";
import {
  COLUMN_TITLES,
  fmtCount,
  fmtPercent,
  JOURNEY_COLORS,
  journeyGraph,
  type JourneyLink,
  type JourneyNode,
} from "../../lib/mcp-analytics-view";
import type { McpJourney } from "../../lib/api";
import { space } from "../../ui/tokens.stylex";

const styles = stylex.create({
  // Six columns stay readable on a phone by scrolling sideways.
  scroller: { overflowX: "auto", marginTop: space.s12 },
  inner: { minWidth: mcpAnalyticsScale.journeyMinWidth },
  svg: { display: "block", overflow: "visible" },
});

const NODE_W = 6;
const HEIGHT = 260;
/** Room over the plot for the column titles. */
const HEAD = 22;
const LABEL_H = 16;
const LABEL_PAD = 5;
const LABEL_MAX = 26;
const FONT = 10;

const short = (label: string) =>
  label.length > LABEL_MAX ? `${label.slice(0, LABEL_MAX - 1)}…` : label;

function bandPath(
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  width: number,
): string {
  const mid = (x0 + x1) / 2;
  return [
    `M${x0},${y0}`,
    `C${mid},${y0} ${mid},${y1} ${x1},${y1}`,
    `L${x1},${y1 + width}`,
    `C${mid},${y1 + width} ${mid},${y0 + width} ${x0},${y0 + width}`,
    "Z",
  ].join(" ");
}

function nodeColor(node: JourneyNode, focus: string | null): string {
  if (node.kind === "error") return JOURNEY_COLORS.error;
  if (node.kind === "ok") return JOURNEY_COLORS.ok;
  if (node.kind === "init" || node.kind === "ended" || node.kind === "other")
    return JOURNEY_COLORS.quiet;
  return !focus || node.label === focus
    ? JOURNEY_COLORS.focus
    : JOURNEY_COLORS.tool;
}

function bandStyle(
  link: JourneyLink,
  nodes: Map<string, JourneyNode>,
  focus: string | null,
) {
  if (link.failed) return { fill: JOURNEY_COLORS.error, opacity: 0.45 };
  const source = nodes.get(link.source);
  const target = nodes.get(link.target);
  const touchesFocus =
    !!focus && (source?.label === focus || target?.label === focus);
  return touchesFocus
    ? { fill: JOURNEY_COLORS.focus, opacity: 0.7 }
    : { fill: JOURNEY_COLORS.focus, opacity: 0.18 };
}

/**
 * Session journeys: every session's first tool calls, left to right, and
 * how it ended. Bands are as wide as the sessions on them; those that ended
 * on a failed call run red the whole way.
 */
export function JourneyChart({
  journeys,
  focus,
}: {
  journeys: McpJourney[];
  /** The tool the chart is about: its node and bands stand out. */
  focus: string | null;
}) {
  const [ref, measured] = useElementWidth<HTMLDivElement>();
  const graph = journeyGraph(journeys, { focus, height: HEIGHT, gap: 8 });
  const width = Math.max(measured, 1);
  const lastColumn = COLUMN_TITLES.length - 1;
  const x = (column: number) => (column / lastColumn) * (width - NODE_W);
  const nodes = new Map(graph.nodes.map((n) => [n.id, n]));

  return (
    <div {...stylex.props(styles.scroller)}>
      <div ref={ref} {...stylex.props(styles.inner)}>
        {measured > 0 && (
          <svg
            role="img"
            aria-label={`Session journeys of ${fmtCount(graph.sessions)} sessions`}
            width={width}
            height={HEIGHT + HEAD}
            viewBox={`0 -${HEAD} ${width} ${HEIGHT + HEAD}`}
            {...stylex.props(styles.svg)}
          >
            {COLUMN_TITLES.map((title, column) => (
              <text
                key={title}
                aria-hidden
                x={column === lastColumn ? width : x(column)}
                y={-HEAD + FONT}
                textAnchor={column === lastColumn ? "end" : "start"}
                fontSize={FONT + 1}
                fontWeight={500}
                fill={JOURNEY_COLORS.headInk}
              >
                {title}
              </text>
            ))}
            {graph.links.map((link) => {
              const source = nodes.get(link.source)!;
              const target = nodes.get(link.target)!;
              const look = bandStyle(link, nodes, focus);
              return (
                <path
                  key={`${link.source}>${link.target}>${link.failed}`}
                  d={bandPath(
                    x(source.column) + NODE_W,
                    link.sy,
                    x(target.column),
                    link.ty,
                    link.width,
                  )}
                  fill={look.fill}
                  fillOpacity={look.opacity}
                >
                  <title>
                    {`${source.label} → ${target.label}: ${fmtCount(link.sessions)} sessions (${fmtPercent(link.sessions, graph.sessions)})${link.failed ? ", ended on an error" : ""}`}
                  </title>
                </path>
              );
            })}
            {graph.nodes.map((node) => (
              <rect
                key={node.id}
                x={x(node.column)}
                y={node.y}
                width={NODE_W}
                height={node.height}
                rx={2}
                fill={nodeColor(node, focus)}
              >
                <title>
                  {`${node.label}: ${fmtCount(node.sessions)} sessions (${fmtPercent(node.sessions, graph.sessions)})`}
                </title>
              </rect>
            ))}
            {graph.nodes
              .filter((node) => node.height >= 3 || node.kind === "error")
              .map((node) => {
                const label = short(node.label);
                const w = label.length * FONT * 0.58 + LABEL_PAD * 2;
                // Labels sit just inside a node's right, or its left at the
                // last column, centred on it.
                const atEnd = node.column === lastColumn;
                const lx = atEnd
                  ? x(node.column) - w - 4
                  : x(node.column) + NODE_W + 4;
                const ly = Math.min(
                  Math.max(node.y + node.height / 2 - LABEL_H / 2, 0),
                  HEIGHT - LABEL_H,
                );
                const strong = !!focus && node.label === focus;
                return (
                  <g key={`${node.id}:label`} pointerEvents="none">
                    <rect
                      x={lx}
                      y={ly}
                      width={w}
                      height={LABEL_H}
                      rx={5}
                      fill={JOURNEY_COLORS.labelFill}
                      fillOpacity={0.92}
                    />
                    <text
                      x={lx + LABEL_PAD}
                      y={ly + LABEL_H / 2}
                      dominantBaseline="central"
                      fontSize={FONT}
                      fontWeight={strong ? 600 : 400}
                      fill={JOURNEY_COLORS.labelInk}
                    >
                      {label}
                    </text>
                  </g>
                );
              })}
          </svg>
        )}
      </div>
    </div>
  );
}
