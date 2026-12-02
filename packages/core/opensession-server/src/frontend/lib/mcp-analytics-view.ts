// The MCP analytics page's arithmetic (components/McpAnalytics.tsx): the
// session journey chart's nodes and bands, the lines that read it out, and
// the text an Ask session gets. Pure, so it is tested without a browser.

import type {
  McpAnalyticsRange,
  McpAnalyticsSummary,
  McpJourney,
} from "./api/mcp-analytics";
import { OTHER_COLOR, POINT_RING, slot } from "./viz";

/** The journey chart's palette, from the chart kit's slots: the tool in
 *  focus in slot 1, success green, errors red, the rest neutral. */
export const JOURNEY_COLORS = {
  focus: slot(1),
  tool: "color-mix(in srgb, var(--viz-1) 45%, transparent)",
  quiet: OTHER_COLOR,
  ok: slot(2),
  error: slot(8),
  labelFill: POINT_RING,
  labelInk: "var(--text)",
  headInk: "var(--text-faint)",
} as const;

export const JOURNEY_STEPS = 4;
/** Tools a step column names before the rest fold into "Other tools". */
export const MAX_TOOLS_PER_STEP = 6;

export const ENDED = "Ended";
export const OTHER = "Other tools";
export const COMPLETED = "Completed";
export const FAILED = "Error";
export const INIT = "Init";

export const RANGES: Array<{ value: McpAnalyticsRange; label: string }> = [
  { value: "24h", label: "Last 24 hours" },
  { value: "7d", label: "Last 7 days" },
  { value: "30d", label: "Last 30 days" },
];

export const COLUMN_TITLES = [
  "Init",
  "1st tool",
  "2nd tool",
  "3rd tool",
  "4th tool",
  "Outcome",
];

export type NodeKind = "init" | "tool" | "other" | "ended" | "ok" | "error";

export interface JourneyNode {
  id: string;
  column: number;
  label: string;
  kind: NodeKind;
  sessions: number;
  /** Laid out: the node's top and height, in chart units. */
  y: number;
  height: number;
}

export interface JourneyLink {
  source: string;
  target: string;
  sessions: number;
  /** The sessions on this band ended on a failed call. */
  failed: boolean;
  /** Laid out: where the band leaves its source and meets its target. */
  sy: number;
  ty: number;
  width: number;
}

export interface JourneyGraph {
  nodes: JourneyNode[];
  links: JourneyLink[];
  sessions: number;
  height: number;
}

const nodeId = (column: number, label: string) => `${column}:${label}`;

/** The tools a step column names: its busiest, the rest are "Other". */
function namedTools(journeys: McpJourney[], step: number, keep: string | null) {
  const counts = new Map<string, number>();
  for (const j of journeys) {
    const tool = j.steps[step];
    if (tool) counts.set(tool, (counts.get(tool) ?? 0) + j.sessions);
  }
  const named = new Set(
    [...counts.entries()]
      .sort((a, b) => b[1] - a[1])
      .slice(0, MAX_TOOLS_PER_STEP)
      .map(([tool]) => tool),
  );
  if (keep && counts.has(keep)) named.add(keep);
  return named;
}

/** The labels one journey passes through, Init to its outcome. */
function pathOf(journey: McpJourney, named: Set<string>[]): string[] {
  const path = [INIT];
  for (let step = 0; step < JOURNEY_STEPS; step++) {
    const tool = journey.steps[step];
    path.push(!tool ? ENDED : named[step]!.has(tool) ? tool : OTHER);
  }
  path.push(journey.lastError ? FAILED : COMPLETED);
  return path;
}

function kindOf(column: number, label: string): NodeKind {
  if (column === 0) return "init";
  if (column === JOURNEY_STEPS + 1) return label === FAILED ? "error" : "ok";
  if (label === ENDED) return "ended";
  if (label === OTHER) return "other";
  return "tool";
}

// Ended on top (as in the reading order "who left first"), then the busiest
// tools, Other last; Completed above Error.
function nodeOrder(a: JourneyNode, b: JourneyNode): number {
  const rank = (n: JourneyNode) =>
    n.kind === "ended"
      ? 0
      : n.kind === "other"
        ? 2
        : n.kind === "error"
          ? 3
          : 1;
  return rank(a) - rank(b) || b.sessions - a.sessions;
}

/**
 * The journey chart: one column per step, nodes sized by sessions, a band
 * for every pair of neighbours sessions pass between. Bands of sessions
 * that ended on an error are kept apart so they can be drawn red the whole
 * way. Laid out in a box `height` tall with `gap` between nodes.
 */
export function journeyGraph(
  journeys: McpJourney[],
  options: { focus?: string | null; height?: number; gap?: number } = {},
): JourneyGraph {
  const height = options.height ?? 240;
  const gap = options.gap ?? 6;
  const named = Array.from({ length: JOURNEY_STEPS }, (_, step) =>
    namedTools(journeys, step, options.focus ?? null),
  );
  const nodes = new Map<string, JourneyNode>();
  const links = new Map<string, JourneyLink>();
  let sessions = 0;
  for (const journey of journeys) {
    if (journey.sessions <= 0) continue;
    sessions += journey.sessions;
    const path = pathOf(journey, named);
    path.forEach((label, column) => {
      const id = nodeId(column, label);
      const node = nodes.get(id) ?? {
        id,
        column,
        label,
        kind: kindOf(column, label),
        sessions: 0,
        y: 0,
        height: 0,
      };
      node.sessions += journey.sessions;
      nodes.set(id, node);
      if (column === 0) return;
      const source = nodeId(column - 1, path[column - 1]!);
      const key = `${source}>${id}>${journey.lastError ? 1 : 0}`;
      const link = links.get(key) ?? {
        source,
        target: id,
        sessions: 0,
        failed: journey.lastError,
        sy: 0,
        ty: 0,
        width: 0,
      };
      link.sessions += journey.sessions;
      links.set(key, link);
    });
  }

  const columns: JourneyNode[][] = Array.from(
    { length: JOURNEY_STEPS + 2 },
    () => [],
  );
  for (const node of nodes.values()) columns[node.column]!.push(node);
  const most = Math.max(1, ...columns.map((c) => c.length));
  const scale = sessions ? (height - gap * (most - 1)) / sessions : 0;
  for (const column of columns) {
    column.sort(nodeOrder);
    let y = 0;
    for (const node of column) {
      node.y = y;
      node.height = Math.max(1, node.sessions * scale);
      y += node.height + gap;
    }
  }

  // Bands leave a node in the order their targets stand, and enter one in
  // the order their sources stand, so neighbouring bands never cross at a
  // node. Failed sessions run along the bottom of each pair.
  const list = [...links.values()];
  const pos = (id: string) => nodes.get(id)!;
  const outOffset = new Map<string, number>();
  const inOffset = new Map<string, number>();
  const byTarget = [...list].sort(
    (a, b) =>
      pos(a.target).y - pos(b.target).y || Number(a.failed) - Number(b.failed),
  );
  for (const link of byTarget) {
    link.width = Math.max(0.5, link.sessions * scale);
    const used = outOffset.get(link.source) ?? 0;
    link.sy = pos(link.source).y + used;
    outOffset.set(link.source, used + link.sessions * scale);
  }
  const bySource = [...list].sort(
    (a, b) =>
      pos(a.source).y - pos(b.source).y || Number(a.failed) - Number(b.failed),
  );
  for (const link of bySource) {
    const used = inOffset.get(link.target) ?? 0;
    link.ty = pos(link.target).y + used;
    inOffset.set(link.target, used + link.sessions * scale);
  }

  return {
    nodes: columns.flat(),
    links: bySource,
    sessions,
    height,
  };
}

export const fmtCount = (n: number) => n.toLocaleString("en-US");

export function fmtPercent(part: number, whole: number): string {
  if (!whole) return "0%";
  const pct = (part / whole) * 100;
  return `${pct >= 10 || pct === 0 ? Math.round(pct) : pct.toFixed(1)}%`;
}

/** The busiest value of a tally, and its share. */
function top(
  counts: Map<string, number>,
): { name: string; share: number } | null {
  let best: [string, number] | null = null;
  let total = 0;
  for (const entry of counts) {
    total += entry[1];
    if (!best || entry[1] > best[1]) best = entry;
  }
  return best && total ? { name: best[0], share: best[1] / total } : null;
}

export interface JourneyInsight {
  tone: "error" | "neutral";
  /** Plain text around one bold name: before, the name, after. */
  parts: [string, string, string];
}

/** The chart read out in three lines: how many failed, how journeys start,
 *  and what comes after the tool in focus (or after the usual first call). */
export function journeyInsights(
  journeys: McpJourney[],
  focus: string | null,
): JourneyInsight[] {
  const total = journeys.reduce((sum, j) => sum + j.sessions, 0);
  if (!total) return [];
  const failed = journeys.reduce(
    (sum, j) => sum + (j.anyError ? j.sessions : 0),
    0,
  );
  const out: JourneyInsight[] = [];
  out.push(
    focus
      ? {
          tone: "error",
          parts: [
            `${fmtCount(failed)} of ${fmtCount(total)} sessions with `,
            focus,
            ` hit an error (${fmtPercent(failed, total)}).`,
          ],
        }
      : {
          tone: "error",
          parts: [
            `${fmtCount(failed)} of ${fmtCount(total)} sessions `,
            "hit an error",
            ` (${fmtPercent(failed, total)}).`,
          ],
        },
  );
  const firsts = new Map<string, number>();
  for (const j of journeys)
    if (j.steps[0])
      firsts.set(j.steps[0], (firsts.get(j.steps[0]) ?? 0) + j.sessions);
  const first = top(firsts);
  if (first)
    out.push({
      tone: "neutral",
      parts: [
        "Agents most often call ",
        first.name,
        ` first (${Math.round(first.share * 100)}% of the journeys below).`,
      ],
    });
  const after = focus ?? first?.name;
  if (after) {
    const next = new Map<string, number>();
    for (const j of journeys) {
      const at = j.steps.indexOf(after);
      const following = at >= 0 ? j.steps[at + 1] : undefined;
      if (following)
        next.set(following, (next.get(following) ?? 0) + j.sessions);
    }
    const then = top(next);
    if (then)
      out.push({
        tone: "neutral",
        parts: [
          focus
            ? "Next, agents most often call "
            : `After ${after}, agents most often call `,
          then.name,
          ` (${Math.round(then.share * 100)}%).`,
        ],
      });
  }
  return out;
}

export function rangeLabel(range: McpAnalyticsRange): string {
  return RANGES.find((r) => r.value === range)?.label ?? range;
}

/** A bucket's axis label: the hour for a day's view, the date otherwise. */
export function bucketLabel(iso: string, bucket: "hour" | "day"): string {
  const date = new Date(iso);
  return bucket === "hour"
    ? date.toLocaleTimeString([], { hour: "numeric" })
    : date.toLocaleDateString([], {
        month: "short",
        day: "numeric",
        timeZone: "UTC",
      });
}

/** A bucket's readout heading: the day and, for hours, the time. */
export function bucketTitle(iso: string, bucket: "hour" | "day"): string {
  const date = new Date(iso);
  return bucket === "hour"
    ? date.toLocaleString([], {
        weekday: "short",
        hour: "numeric",
        minute: "2-digit",
      })
    : date.toLocaleDateString([], {
        weekday: "short",
        month: "short",
        day: "numeric",
        timeZone: "UTC",
      });
}

/** The page's numbers as text, pasted into an Ask session so its first turn
 *  can answer from them. */
export function mcpAnalyticsSnapshot(summary: McpAnalyticsSummary): string {
  const { totals } = summary;
  const lines = [
    `MCP analytics from PostHog (project ${summary.project.name}), ${rangeLabel(summary.range).toLowerCase()}, read ${summary.fetchedAt}.`,
    `Tool calls: ${fmtCount(totals.calls)}, ${fmtCount(totals.errors)} failed (${fmtPercent(totals.errors, totals.calls)}).`,
    `Sessions: ${fmtCount(totals.sessions)}, ${fmtCount(totals.errorSessions)} with an error (${fmtPercent(totals.errorSessions, totals.sessions)}).`,
    "",
    "Tools (calls, error rate, sessions):",
    ...summary.tools
      .slice(0, 25)
      .map(
        (t) =>
          `- ${t.tool}: ${fmtCount(t.calls)} calls, ${fmtPercent(t.errors, t.calls)} errors, ${fmtCount(t.sessions)} sessions`,
      ),
    "",
    summary.tool
      ? `Most common journeys of sessions that called ${summary.tool} (first ${JOURNEY_STEPS} calls, outcome = last call):`
      : `Most common journeys (first ${JOURNEY_STEPS} calls, outcome = last call):`,
    ...summary.journeys
      .slice(0, 20)
      .map(
        (j) =>
          `- ${j.steps.join(" > ")}${j.steps.length < JOURNEY_STEPS ? " > ended" : ""}: ${fmtCount(j.sessions)} sessions, ${j.lastError ? "ended on an error" : j.anyError ? "completed after an error" : "completed"}`,
      ),
  ];
  return lines.join("\n");
}

export function suggestedQuestions(summary: McpAnalyticsSummary): string[] {
  const worst = [...summary.tools]
    .filter((t) => t.calls >= 20)
    .sort((a, b) => b.errors / b.calls - a.errors / a.calls)[0];
  const questions = [
    "Which tools fail most often, and why?",
    "Make a chart of sessions per client each day",
  ];
  if (worst) questions.push(`Why does ${worst.tool} fail?`);
  questions.push(
    summary.tool
      ? `Where do sessions with ${summary.tool} go wrong?`
      : "Where do agents give up?",
  );
  return questions;
}
