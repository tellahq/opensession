import * as stylex from "@stylexjs/stylex";
import { motion, useReducedMotion } from "motion/react";
import { useId, useRef, useState } from "react";
import { useElementWidth } from "../../hooks/useElementWidth";
import type { McpJourney } from "../../lib/api";
import { mcpAnalyticsScale } from "../../lib/mcp-analytics.stylex";
import {
  COLUMN_TITLES,
  fmtCount,
  fmtPercent,
  JOURNEY_COLORS,
  journeyGraph,
  journeyHighlight,
  journeyLabels,
  type JourneyHighlight,
  type JourneyLink,
  type JourneyNode,
} from "../../lib/mcp-analytics-view";
import { duration, ease } from "../../ui/motion";
import { layer, motion as motionToken, space } from "../../ui/tokens.stylex";
import { Readout } from "./chart-kit";

const styles = stylex.create({
  // The readout sits on this, outside the scroller, so it is never clipped.
  frame: { position: "relative", marginTop: space.s12 },
  // Six columns stay readable on a phone by scrolling sideways.
  scroller: { overflowX: "auto", overflowY: "hidden" },
  inner: { minWidth: mcpAnalyticsScale.journeyMinWidth },
  svg: { display: "block", overflow: "visible", touchAction: "pan-x pan-y" },
  // Hover dims and lights bands and nodes in place, on the app's curve.
  fade: {
    transitionProperty: "fill-opacity, opacity",
    transitionDuration: motionToken.micro,
    transitionTimingFunction: motionToken.ease,
  },
  pointer: { cursor: "pointer", outline: "none" },
  readout: {
    position: "absolute",
    top: 0,
    left: 0,
    zIndex: layer.sticky,
    pointerEvents: "none",
  },
});

const NODE_W = 6;
const HEIGHT = 260;
/** Room over the plot for the column titles. */
const HEAD = 22;
const LABEL_H = 16;
const LABEL_PAD = 5;
const LABEL_MAX = 26;
const FONT = 10;
/** A node's hit box reaches past its thin bar, so it is easy to point at. */
const HIT_PAD = 6;
const HIT_MIN = 12;
/** The readout's offset from the pointer, and how wide it is taken to be
 *  when choosing which side of the pointer it opens on. */
const READOUT_GAP = 16;
const READOUT_W = 240;
/** Past this far down the readout opens above the pointer instead. */
const READOUT_H = 100;

const short = (label: string) =>
  label.length > LABEL_MAX ? `${label.slice(0, LABEL_MAX - 1)}…` : label;
const labelWidth = (label: string) =>
  short(label).length * FONT * 0.58 + LABEL_PAD * 2;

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

/** A band's colour and strength: red for sessions that ended on an error,
 *  grey for those that stopped, the tool colour otherwise; full where the
 *  hovered sessions run, faint everywhere else. */
function bandLook(
  link: JourneyLink,
  source: JourneyNode,
  target: JourneyNode,
  focus: string | null,
  lit: JourneyHighlight | null,
) {
  const ended = source.kind === "ended" || target.kind === "ended";
  const fill = link.failed
    ? JOURNEY_COLORS.error
    : ended
      ? JOURNEY_COLORS.ended
      : JOURNEY_COLORS.focus;
  if (lit) {
    if (!lit.links.has(link.key)) return { fill, opacity: 0.05 };
    return { fill, opacity: link.failed ? 0.75 : ended ? 0.4 : 0.6 };
  }
  if (link.failed) return { fill, opacity: 0.4 };
  if (ended) return { fill, opacity: 0.16 };
  const touchesFocus =
    !!focus && (source.label === focus || target.label === focus);
  return { fill, opacity: touchesFocus ? 0.6 : 0.2 };
}

type Target = { node: string } | { link: string };

interface Active {
  target: Target;
  /** Where the readout opens, in the plot's own pixels. */
  x: number;
  y: number;
  /** Raised by a finger: the hint says to tap again. */
  touch: boolean;
  /** Opens left of the point, near the right edge. */
  flip: boolean;
}

/** Where the readout opens for a point in the chart's frame. */
const placeAt = (x: number, y: number, frameWidth: number, touch: boolean) => ({
  x,
  y,
  touch,
  flip: x + READOUT_GAP + READOUT_W > frameWidth,
});

const sameTarget = (a: Target | undefined, b: Target) =>
  !!a &&
  ("node" in a && "node" in b
    ? a.node === b.node
    : "link" in a && "link" in b && a.link === b.link);

/**
 * Session journeys: every session's first tool calls, left to right, and
 * how it ended. Bands are as wide as the sessions on them; those that ended
 * on a failed call run red the whole way. Pointing at a node or band lights
 * every band its sessions travel and reads them out; a tool's node follows
 * that tool's sessions, as its row in Tools does.
 */
export function JourneyChart({
  journeys,
  focus,
  onSelectTool,
}: {
  journeys: McpJourney[];
  /** The tool the chart is about: its node and bands stand out. */
  focus: string | null;
  /** A tool node was clicked: follow its sessions, or null for all. */
  onSelectTool: (tool: string | null) => void;
}) {
  const [ref, measured] = useElementWidth<HTMLDivElement>();
  const frameRef = useRef<HTMLDivElement>(null);
  const [active, setActive] = useState<Active | null>(null);
  const [keyboard, setKeyboard] = useState<string | null>(null);
  const pointerType = useRef("mouse");
  const clipId = useId();
  const reduced = useReducedMotion();
  const move = reduced
    ? { duration: 0 }
    : { type: "tween" as const, duration: duration.large, ease };

  const graph = journeyGraph(journeys, { focus, height: HEIGHT, gap: 8 });
  const width = Math.max(measured, 1);
  const lastColumn = COLUMN_TITLES.length - 1;
  const x = (column: number) => (column / lastColumn) * (width - NODE_W);
  const nodes = new Map(graph.nodes.map((n) => [n.id, n]));
  const labels = journeyLabels(graph.nodes, {
    height: HEIGHT,
    labelHeight: LABEL_H,
  });
  const lit = active ? journeyHighlight(graph, active.target) : null;

  const point = (event: React.PointerEvent, target: Target) => {
    pointerType.current = event.pointerType;
    const box = frameRef.current?.getBoundingClientRect();
    if (!box) return;
    setActive({
      target,
      ...placeAt(
        event.clientX - box.left,
        event.clientY - box.top,
        box.width,
        event.pointerType === "touch",
      ),
    });
  };

  const choose = (node: JourneyNode) => {
    if (node.kind !== "tool") return;
    // A finger's first tap reads the node out; the second follows it.
    if (
      pointerType.current === "touch" &&
      !sameTarget(active?.target, { node: node.id })
    )
      return;
    onSelectTool(node.label === focus ? null : node.label);
    setActive(null);
  };

  const readout = active ? readoutFor(active.target) : null;
  function readoutFor(target: Target) {
    const share = (n: number) =>
      `${fmtCount(n)} (${fmtPercent(n, graph.sessions)})`;
    if ("node" in target) {
      const node = nodes.get(target.node);
      if (!node) return null;
      return {
        title: node.kind === "init" ? "All sessions" : node.label,
        note: COLUMN_TITLES[node.column],
        rows: [
          {
            label: "Sessions",
            color: JOURNEY_COLORS.focus,
            value: share(node.sessions),
          },
          {
            label: "Ended on an error",
            color: JOURNEY_COLORS.error,
            value: `${fmtCount(node.failed)} (${fmtPercent(node.failed, node.sessions)})`,
          },
        ],
        hint:
          node.kind !== "tool"
            ? undefined
            : node.label === focus
              ? "Click to show all sessions"
              : "Click to follow these sessions",
      };
    }
    const link = graph.links.find((l) => l.key === target.link);
    const source = link && nodes.get(link.source);
    const destination = link && nodes.get(link.target);
    if (!link || !source || !destination) return null;
    return {
      title: `${source.label} → ${destination.label}`,
      note: `${COLUMN_TITLES[source.column]} to ${COLUMN_TITLES[destination.column]?.toLowerCase()}`,
      rows: [
        {
          label: link.failed ? "Ended on an error" : "Sessions",
          color: link.failed ? JOURNEY_COLORS.error : JOURNEY_COLORS.focus,
          value: share(link.sessions),
        },
      ],
      hint: undefined,
    };
  }

  const flip = !!active?.flip;
  const above = !!active && active.y + READOUT_GAP + READOUT_H > HEIGHT + HEAD;

  return (
    <div ref={frameRef} {...stylex.props(styles.frame)}>
      <div {...stylex.props(styles.scroller)}>
        <div ref={ref} {...stylex.props(styles.inner)}>
          {measured > 0 && (
            <svg
              role="img"
              aria-label={`Session journeys of ${fmtCount(graph.sessions)} sessions`}
              width={width}
              height={HEIGHT + HEAD}
              viewBox={`0 -${HEAD} ${width} ${HEIGHT + HEAD}`}
              onPointerLeave={() => setActive(null)}
              {...stylex.props(styles.svg)}
            >
              <defs>
                <clipPath id={clipId}>
                  {/* The bands sweep in from Init once, on first draw. */}
                  <motion.rect
                    x={-HIT_PAD}
                    y={-HEAD}
                    height={HEIGHT + HEAD * 2}
                    initial={{ width: reduced ? width + HIT_PAD * 2 : 0 }}
                    animate={{ width: width + HIT_PAD * 2 }}
                    transition={
                      reduced
                        ? { duration: 0 }
                        : { type: "tween", duration: 0.7, ease }
                    }
                  />
                </clipPath>
              </defs>
              {/* Under everything: a tap on empty plot puts the readout away. */}
              <rect
                x={0}
                y={0}
                width={width}
                height={HEIGHT}
                fill="transparent"
                onPointerDown={() => setActive(null)}
              />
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
              <g clipPath={`url(#${clipId})`}>
                {graph.links.map((link) => {
                  const source = nodes.get(link.source)!;
                  const target = nodes.get(link.target)!;
                  const look = bandLook(link, source, target, focus, lit);
                  const d = bandPath(
                    x(source.column) + NODE_W,
                    link.sy,
                    x(target.column),
                    link.ty,
                    link.width,
                  );
                  return (
                    <motion.path
                      key={link.key}
                      initial={{ d, opacity: 0 }}
                      animate={{ d, opacity: 1 }}
                      transition={move}
                      fill={look.fill}
                      fillOpacity={look.opacity}
                      onPointerEnter={(e) => point(e, { link: link.key })}
                      onPointerMove={(e) => point(e, { link: link.key })}
                      {...stylex.props(styles.fade)}
                    />
                  );
                })}
              </g>
              {graph.nodes.map((node) => {
                const dim = !!lit && !lit.nodes.has(node.id);
                const tool = node.kind === "tool";
                const hitW =
                  NODE_W +
                  HIT_PAD * 2 +
                  (labels.has(node.id) ? labelWidth(node.label) : 0);
                const atEnd = node.column === lastColumn;
                const hitH = Math.max(node.height, HIT_MIN);
                const hitY = node.y + node.height / 2 - hitH / 2;
                return (
                  <g
                    key={node.id}
                    role={tool ? "button" : undefined}
                    tabIndex={tool ? 0 : undefined}
                    aria-label={
                      tool
                        ? node.label === focus
                          ? `Show all sessions, not only ${node.label}`
                          : `Follow sessions with ${node.label}, ${COLUMN_TITLES[node.column]}`
                        : undefined
                    }
                    onPointerEnter={(e) => point(e, { node: node.id })}
                    onPointerMove={(e) => point(e, { node: node.id })}
                    onClick={() => choose(node)}
                    onFocus={(e) => {
                      // A click focuses the node too; only a keyboard rings it.
                      if (!e.currentTarget.matches(":focus-visible")) return;
                      const scroll = frameRef.current?.firstElementChild;
                      setKeyboard(node.id);
                      setActive({
                        target: { node: node.id },
                        ...placeAt(
                          x(node.column) + NODE_W - (scroll?.scrollLeft ?? 0),
                          HEAD + node.y + node.height / 2,
                          frameRef.current?.clientWidth ?? width,
                          false,
                        ),
                      });
                    }}
                    onBlur={() => {
                      setKeyboard(null);
                      setActive(null);
                    }}
                    onKeyDown={(e) => {
                      if (e.key !== "Enter" && e.key !== " ") return;
                      e.preventDefault();
                      pointerType.current = "keyboard";
                      choose(node);
                    }}
                    {...stylex.props(tool && styles.pointer)}
                  >
                    <rect
                      x={
                        atEnd
                          ? x(node.column) - hitW + NODE_W + HIT_PAD
                          : x(node.column) - HIT_PAD
                      }
                      y={hitY}
                      width={hitW}
                      height={hitH}
                      fill="transparent"
                    />
                    <motion.rect
                      initial={{ y: node.y, height: node.height, opacity: 0 }}
                      animate={{ y: node.y, height: node.height, opacity: 1 }}
                      transition={move}
                      x={x(node.column)}
                      width={NODE_W}
                      rx={2}
                      fill={nodeColor(node, focus)}
                      fillOpacity={dim ? 0.3 : 1}
                      {...stylex.props(styles.fade)}
                    />
                    {keyboard === node.id && (
                      <rect
                        x={x(node.column) - 3}
                        y={node.y - 3}
                        width={NODE_W + 6}
                        height={node.height + 6}
                        rx={5}
                        fill="none"
                        stroke="var(--accent-ink)"
                        strokeWidth={2}
                      />
                    )}
                  </g>
                );
              })}
              {graph.nodes.map((node) => {
                const ly = labels.get(node.id);
                if (ly === undefined) return null;
                const label = short(node.label);
                const w = labelWidth(node.label);
                // Labels sit just right of a node, or left of it in the last
                // column, centred on it.
                const lx =
                  node.column === lastColumn
                    ? x(node.column) - w - 4
                    : x(node.column) + NODE_W + 4;
                const strong = !!focus && node.label === focus;
                const dim = !!lit && !lit.nodes.has(node.id);
                return (
                  <motion.g
                    key={`${node.id}:label`}
                    pointerEvents="none"
                    initial={{ x: lx, y: ly, opacity: 0 }}
                    animate={{ x: lx, y: ly, opacity: dim ? 0.35 : 1 }}
                    transition={move}
                  >
                    <rect
                      width={w}
                      height={LABEL_H}
                      rx={5}
                      fill={JOURNEY_COLORS.labelFill}
                      fillOpacity={0.92}
                    />
                    <text
                      x={LABEL_PAD}
                      y={LABEL_H / 2}
                      dominantBaseline="central"
                      fontSize={FONT}
                      fontWeight={strong ? 600 : 400}
                      fill={JOURNEY_COLORS.labelInk}
                    >
                      {label}
                    </text>
                  </motion.g>
                );
              })}
            </svg>
          )}
        </div>
      </div>
      {active && readout && (
        <motion.div
          aria-hidden
          initial={{ opacity: 0 }}
          animate={{
            opacity: 1,
            x: flip ? active.x - READOUT_GAP : active.x + READOUT_GAP,
            y: above ? active.y - READOUT_GAP : active.y + READOUT_GAP,
          }}
          transition={
            reduced ? { duration: 0 } : { duration: duration.micro, ease }
          }
          style={{
            translateX: flip ? "-100%" : undefined,
            translateY: above ? "-100%" : undefined,
          }}
          {...stylex.props(styles.readout)}
        >
          <Readout
            title={readout.title}
            note={readout.note}
            rows={readout.rows}
            hint={
              active.touch && readout.hint
                ? readout.hint.replace("Click", "Tap again")
                : readout.hint
            }
          />
        </motion.div>
      )}
    </div>
  );
}
