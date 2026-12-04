import * as React from "react";
import type { SessionUsage } from "../lib/types";
import type {
  ContextBreakdown,
  ContextSectionKind,
} from "@tellahq/opensession-protocol/events";
import * as stylex from "@stylexjs/stylex";
import { Dot } from "../ui/status";
import { fmtTokens, fmtUsd } from "../lib/usage-format";
import { chart } from "../lib/composer.stylex";
import {
  color,
  leading,
  motion,
  radius,
  space,
  stroke,
  text,
  weight,
} from "../ui/tokens.stylex";

const styles = stylex.create({
  breakdown: { marginTop: space.s8 },
  bar: {
    display: "flex",
    height: space.s6,
    width: "100%",
    gap: stroke.hairline,
    overflow: "hidden",
    borderRadius: radius.pill,
    ["cornerShape"]: "round",
    backgroundColor: color.line,
  },
  segment: {
    height: "100%",
    minWidth: stroke.hairline,
    backgroundColor: color.current,
  },
  legend: {
    display: "flex",
    flexDirection: "column",
    gap: space.s4,
    margin: 0,
    marginTop: space.s8,
    listStyle: "none",
    padding: 0,
  },
  legendRow: {
    display: "flex",
    alignItems: "baseline",
    justifyContent: "space-between",
    gap: space.s16,
  },
  legendName: {
    display: "flex",
    minWidth: 0,
    alignItems: "center",
    gap: space.s6,
    color: color.dim,
  },
  truncate: {
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
  },
  legendValue: { flex: "none", fontVariantNumeric: "tabular-nums" },
  legendPct: {
    marginLeft: space.s6,
    display: "inline-block",
    width: space.s32,
    textAlign: "right",
    color: color.faint,
  },
  ring: { rotate: "-90deg" },
  // The meters' opaque track, so a part-filled ring reads as a gauge and
  // not as a spinner.
  ringTrack: { stroke: color.active },
  ringFill: {
    transitionProperty: "stroke-dashoffset",
    transitionDuration: motion.long,
    transitionTimingFunction: motion.ease,
  },
  row: {
    display: "flex",
    alignItems: "baseline",
    justifyContent: "space-between",
    gap: space.s24,
  },
  dim: { color: color.dim },
  faint: { color: color.faint },
  fg: { color: color.fg },
  red: { color: color.red },
  num: { fontVariantNumeric: "tabular-nums" },
  details: { fontSize: text.label, lineHeight: leading.small },
  head: {
    marginBottom: space.s8,
    display: "flex",
    alignItems: "baseline",
    justifyContent: "space-between",
  },
  title: { fontWeight: weight.medium, color: color.fg },
  rows: { display: "flex", flexDirection: "column", gap: space.s6 },
  note: { margin: 0, marginTop: space.s8, color: color.faint },
  rule: {
    marginBlock: space.s8,
    height: stroke.hairline,
    backgroundColor: color.line,
  },
});

/** One chart colour per context section, as ink: the bar segment fills with
 *  `currentColor` and the legend dot takes it too. */
const swatches = stylex.create({
  c1: { color: chart.c1 },
  c2: { color: chart.c2 },
  c3: { color: chart.c3 },
  c4: { color: chart.c4 },
  c5: { color: chart.c5 },
  c6: { color: chart.c6 },
  c7: { color: chart.c7 },
  c8: { color: chart.c8 },
});

/** The ring's fill, by how full the context is. */
const ringTones = stylex.create({
  accent: { stroke: color.accent },
  red: { stroke: color.red },
  yellow: { stroke: color.yellow },
  dim: { stroke: color.dim },
  faint: { stroke: color.faint },
});
export type ContextRingTone = keyof typeof ringTones;

/**
 * Cost and context readouts shared by the composer's usage bar, its ring and
 * the model menu: the running API-equivalent USD spend for the conversation,
 * a ring gauge of how close the context is to being compacted, and what fills
 * it (system prompt, tools, instructions, the conversation) with the token
 * totals. Cost comes directly from the engine's completed provider messages.
 */

/** Fill-level color: neutral under 85%, red once the window is nearly full. */
function fillTone(frac: number): "red" | "dim" {
  return frac >= 0.85 ? "red" : "dim";
}

/**
 * How full the context is, measured two ways. The gauge runs to the point the
 * engine compacts, because that is the next thing that will happen to the
 * conversation; on a 1M model that is well under half the window, so a gauge
 * against the window would sit near empty for a conversation about to be
 * summarized. The warning tone still reads the window itself: only a prompt
 * near the real ceiling is a problem.
 */
export function contextFill(usage: SessionUsage | undefined) {
  const window = usage?.contextWindow || 0;
  const tokens = usage?.contextTokens || 0;
  const compactAt = usage?.context?.compactAtTokens || 0;
  const limit = compactAt > 0 && compactAt < window ? compactAt : window;
  return {
    tokens,
    window,
    limit,
    compacts: limit > 0 && limit < window,
    frac: limit > 0 ? Math.min(tokens / limit, 1) : 0,
    tone: fillTone(window > 0 ? Math.min(tokens / window, 1) : 0),
  };
}

// The conversation first, then what is sent before it. One chart color each:
// the bar and its legend are read against each other, not against meaning.
const SECTIONS: Array<{
  kind: ContextSectionKind;
  label: string;
  swatch: keyof typeof swatches;
}> = [
  { kind: "messages", label: "Messages", swatch: "c1" },
  { kind: "summary", label: "Earlier summary", swatch: "c2" },
  { kind: "system-prompt", label: "System prompt", swatch: "c3" },
  { kind: "instructions", label: "Project instructions", swatch: "c4" },
  { kind: "tools", label: "Tools", swatch: "c5" },
  { kind: "mcp-tools", label: "MCP tools", swatch: "c6" },
  { kind: "skills", label: "Skills", swatch: "c7" },
];

/** The sections in display order, with a section this client does not know
 * (a newer server) folded into one "Other" row instead of dropped: the rows
 * must keep adding up to the total above them. */
export function contextRows(breakdown: ContextBreakdown | undefined) {
  if (!breakdown?.sections.length) return [];
  const known = new Set<string>(SECTIONS.map((section) => section.kind));
  const rows = SECTIONS.flatMap((section) => {
    const tokens = breakdown.sections
      .filter((s) => s.kind === section.kind)
      .reduce((sum, s) => sum + s.tokens, 0);
    return tokens > 0 ? [{ ...section, tokens }] : [];
  });
  const other = breakdown.sections
    .filter((s) => !known.has(s.kind))
    .reduce((sum, s) => sum + s.tokens, 0);
  if (other > 0)
    rows.push({
      kind: "messages",
      label: "Other",
      swatch: "c8",
      tokens: other,
    });
  return rows;
}

/** What fills the context window: one bar, one row per part. */
function ContextSections({ breakdown }: { breakdown: ContextBreakdown }) {
  const rows = contextRows(breakdown);
  const total = rows.reduce((sum, row) => sum + row.tokens, 0);
  if (total <= 0) return null;
  return (
    <div {...stylex.props(styles.breakdown)} data-context-breakdown>
      <div {...stylex.props(styles.bar)} aria-hidden>
        {rows.map((row) => (
          <span
            key={row.label}
            {...stylex.props(styles.segment, swatches[row.swatch])}
            style={{ flexGrow: row.tokens, flexBasis: 0 }}
          />
        ))}
      </div>
      <ul {...stylex.props(styles.legend)}>
        {rows.map((row) => (
          <li key={row.label} {...stylex.props(styles.legendRow)}>
            <span {...stylex.props(styles.legendName)}>
              <Dot tone="current" xstyle={swatches[row.swatch]} />
              <span {...stylex.props(styles.truncate)}>{row.label}</span>
            </span>
            <span {...stylex.props(styles.legendValue)}>
              {fmtTokens(row.tokens)}
              <span {...stylex.props(styles.legendPct)}>
                {Math.round((row.tokens / total) * 100)}%
              </span>
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** When the conversation is next summarized, and how often it has been. */
function compactionNote(
  breakdown: ContextBreakdown | undefined,
  fill: ReturnType<typeof contextFill>,
): string {
  const times = breakdown?.compactions ?? 0;
  return [
    fill.compacts
      ? `Compacts at ${fmtTokens(fill.limit)} of a ${fmtTokens(fill.window)} window`
      : "",
    times > 0 ? `Compacted ${times === 1 ? "once" : `${times} times`}` : "",
  ]
    .filter(Boolean)
    .join(". ");
}

/** SVG progress ring for how full the context window is. */
export function ContextRing({
  frac,
  tone,
  size = 14,
}: {
  frac: number;
  tone: ContextRingTone;
  size?: number;
}) {
  const sw = Math.max(2, size / 8);
  const r = (size - sw) / 2;
  const circ = 2 * Math.PI * r;
  const offset = circ * (1 - Math.min(Math.max(frac, 0), 1));
  return (
    <svg
      width={size}
      height={size}
      viewBox={`0 0 ${size} ${size}`}
      {...stylex.props(styles.ring)}
      aria-hidden
    >
      <circle
        cx={size / 2}
        cy={size / 2}
        r={r}
        fill="none"
        strokeWidth={sw}
        {...stylex.props(styles.ringTrack)}
      />
      <circle
        cx={size / 2}
        cy={size / 2}
        r={r}
        fill="none"
        strokeWidth={sw}
        strokeLinecap="round"
        strokeDasharray={circ}
        strokeDashoffset={offset}
        {...stylex.props(styles.ringFill, ringTones[tone])}
      />
    </svg>
  );
}

function Row({
  label,
  value,
  strong,
}: {
  label: string;
  value: React.ReactNode;
  strong?: boolean;
}) {
  return (
    <div {...stylex.props(styles.row)}>
      <span {...stylex.props(styles.dim)}>{label}</span>
      <span {...stylex.props(styles.num, strong && styles.fg)}>{value}</span>
    </div>
  );
}

export function UsageCost({ usage }: { usage: SessionUsage | undefined }) {
  return (
    <span {...stylex.props(styles.num)}>{fmtUsd(usage?.costUsd ?? 0)}</span>
  );
}

export function UsageDetails({
  usage,
  xstyle,
}: {
  usage: SessionUsage | undefined;
  /** Where it sits in its host: the inset a menu or a card gives it. */
  xstyle?: stylex.StyleXStyles;
}) {
  const fill = contextFill(usage);
  const note = compactionNote(usage?.context, fill);
  const totalIn =
    (usage?.inputTokens ?? 0) +
    (usage?.cacheReadTokens ?? 0) +
    (usage?.cacheCreationTokens ?? 0);
  const cacheHit =
    totalIn > 0
      ? Math.round(((usage?.cacheReadTokens ?? 0) / totalIn) * 100)
      : 0;
  const turns = usage?.turns ?? 0;

  return (
    <div {...stylex.props(styles.details, xstyle)}>
      <div {...stylex.props(styles.head)}>
        <span {...stylex.props(styles.title)}>This conversation</span>
        <span {...stylex.props(styles.dim)}>
          {turns} turn{turns === 1 ? "" : "s"}
        </span>
      </div>
      <div {...stylex.props(styles.rows)}>
        <Row label="Cost" value={<UsageCost usage={usage} />} strong />
        {fill.limit > 0 && (
          <Row
            label="Context"
            value={
              <span {...stylex.props(styles[fill.tone])}>
                {fmtTokens(fill.tokens)} / {fmtTokens(fill.limit)} (
                {Math.round(fill.frac * 100)}%)
              </span>
            }
          />
        )}
      </div>
      {usage?.context && <ContextSections breakdown={usage.context} />}
      {note && <p {...stylex.props(styles.note)}>{note}.</p>}
      <div {...stylex.props(styles.rule)} />
      <div {...stylex.props(styles.rows)}>
        <Row label="Input" value={fmtTokens(usage?.inputTokens ?? 0)} />
        <Row label="Output" value={fmtTokens(usage?.outputTokens ?? 0)} />
        <Row
          label="Cache read"
          value={`${fmtTokens(usage?.cacheReadTokens ?? 0)} (${cacheHit}%)`}
        />
        <Row
          label="Cache write"
          value={fmtTokens(usage?.cacheCreationTokens ?? 0)}
        />
      </div>
    </div>
  );
}
