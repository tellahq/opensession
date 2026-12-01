import * as stylex from "@stylexjs/stylex";
import { sx, type Styles } from "./sx";
import {
  color,
  geometry,
  motion,
  radius,
  shadow,
  space,
  text,
  weight,
} from "./tokens.stylex";

/**
 * Liveness indicators — the pulsing dot and the "Running" pill.
 *
 * Both are yellow, not green: yellow is this app's in-progress tone (the
 * "In progress" lane, the running StatusDot below, the sidebar run clock),
 * while green means a finished, reviewable result — "Ready to merge", an open
 * PR, a passing check. A green dot on running work read as "done" next to
 * those.
 *
 * These were `.working-pill` / `.working-dot` / `.pulse-dot` in the legacy
 * stylesheet, plus five rules that reached in from an ancestor to adjust them
 * (`.viewer-header-compact .working-pill`, `.automations-row .working-pill`,
 * `.msg-busy-inline .pulse-dot`, and a `flex-shrink` fix repeated for
 * `.app-header-title` and `.header-sessionbar`). Those overrides are why this
 * had to become a component rather than a utility swap: a compound selector
 * outranks a single utility class, so the call sites would have kept losing to
 * them. They are props now, or gone:
 *
 *  - the two `flex-shrink: 0` fixes are folded in — a 7px dot should never be
 *    the thing that gives way in a tight row, anywhere;
 *  - `.msg-busy-inline`'s smaller dot is `size={7}`;
 *  - the automations row's truncation is passed in as `className` by the one
 *    caller that wants it;
 *  - `.viewer-header-compact .working-pill` matched nothing (that header shows
 *    a bare dot, never the pill) and is simply dropped.
 *
 * On the animation: the `pulse` keyframes are Tailwind's, not the stylesheet's.
 * Both defined `@keyframes pulse`, Tailwind's sheet is linked second, and
 * keyframes don't cascade by specificity — the last definition wins the whole
 * document. So every legacy `animation: pulse` has in fact been running
 * Tailwind's 0.5 fade rather than the 0.35 it authored. Naming the timing
 * explicitly here keeps exactly what ships today.
 */

const pulse = stylex.keyframes({ "50%": { opacity: 0.5 } });

const styles = stylex.create({
  // The reduced-motion exception rides on the element (`data-pulse`), not on
  // a class name in base.css's list: that blanket kills every animation with
  // !important and hands specific liveness signals back by attribute, so a
  // rename cannot silently freeze the indicator.
  dot: {
    flexShrink: 0,
    borderRadius: radius.pill,
    backgroundColor: color.yellow,
    animationName: pulse,
    animationDuration: motion.pulse,
    animationTimingFunction: "ease-in-out",
    animationIterationCount: "infinite",
  },
  /** Grey: live, but nothing is running (a thread catching up). */
  quiet: { backgroundColor: color.faint },
  large: { width: geometry.dotLarge, height: geometry.dotLarge },
  standalone: { width: geometry.dot, height: geometry.dot },
  inline: { width: geometry.dotInline, height: geometry.dotInline },
  pill: {
    display: "inline-flex",
    flexShrink: 0,
    alignItems: "center",
    gap: space.s6,
    borderRadius: radius.pill,
    backgroundColor: color.yellowSoft,
    paddingInline: space.s10,
    paddingBlock: geometry.pillPadBlock,
    fontSize: text.meta,
    fontWeight: weight.strong,
    color: color.yellow,
  },
});

const dotStyles = stylex.create({
  dot: {
    width: geometry.dot,
    height: geometry.dot,
    flexShrink: 0,
    borderRadius: radius.pill,
  },
  /** Yellow to match the "In progress" lane: green means "In review". */
  running: {
    backgroundColor: color.yellow,
    animationName: pulse,
    animationDuration: motion.pulse,
    animationTimingFunction: "ease-in-out",
    animationIterationCount: "infinite",
  },
  /** A question for the person: blue, glowing, breathing. */
  waiting: {
    backgroundColor: color.blue,
    boxShadow: shadow.glowBlue,
    animationName: pulse,
    animationDuration: motion.pulseWaiting,
    animationTimingFunction: "ease-in-out",
    animationIterationCount: "infinite",
  },
  /** A stopped run is actionable, but it is not a question for the person. */
  failed: { backgroundColor: color.red, boxShadow: shadow.glowRed },
  idle: { backgroundColor: color.faint },
});

export type StatusDotState = "running" | "waiting" | "failed" | "idle";

/**
 * A session's state as the 8px dot a sidebar row or hover card leads with.
 * The live states breathe, and keep breathing under reduced motion: they
 * carry `data-pulse` (base-theme.css hands them their duration back), with
 * the waiting dot's quicker breath keyed on its value.
 */
export function StatusDot({
  state,
  title,
}: {
  state: StatusDotState;
  title?: string;
}) {
  return (
    <span
      title={title}
      data-pulse={
        state === "running" || state === "waiting" ? state : undefined
      }
      {...stylex.props(dotStyles.dot, dotStyles[state])}
    />
  );
}

export function PulseDot({
  size = 8,
  quiet = false,
  className,
}: {
  /** 9px on the chat's busy row; 8px standalone; 7px when it sits inside
   * text or the Running pill. */
  size?: 7 | 8 | 9;
  /** Grey instead of the working yellow. */
  quiet?: boolean;
  className?: string;
}) {
  return (
    <span
      aria-hidden
      data-pulse=""
      {...sx(
        [
          styles.dot,
          quiet && styles.quiet,
          size === 9
            ? styles.large
            : size === 8
              ? styles.standalone
              : styles.inline,
        ],
        className,
      )}
    />
  );
}

export function WorkingPill({
  children = "Running",
  className,
}: {
  children?: React.ReactNode;
  className?: string;
}) {
  return (
    <span {...sx(styles.pill, className)}>
      <PulseDot size={7} />
      {children}
    </span>
  );
}

const toneDot = stylex.create({
  dot: { flexShrink: 0, borderRadius: radius.pill },
  sm: { width: geometry.dotSmall, height: geometry.dotSmall },
  md: { width: geometry.dot, height: geometry.dot },
  badge: { width: geometry.dotBadge, height: geometry.dotBadge },
  green: { backgroundColor: color.green },
  yellow: { backgroundColor: color.yellow },
  blue: { backgroundColor: color.blue },
  red: { backgroundColor: color.red },
  purple: { backgroundColor: color.purple },
  accent: { backgroundColor: color.accent },
  faint: { backgroundColor: color.faint },
  line: { backgroundColor: color.lineStrong },
  current: { backgroundColor: "currentColor" },
  // The tone as a ring instead of a fill: a presence that is away.
  hollow: {
    backgroundColor: color.transparent,
    borderStyle: "solid",
    borderWidth: 2,
    borderColor: color.current,
  },
});

const toneInk = stylex.create({
  green: { color: color.green },
  yellow: { color: color.yellow },
  blue: { color: color.blue },
  red: { color: color.red },
  purple: { color: color.purple },
  accent: { color: color.accent },
  faint: { color: color.faint },
  line: { color: color.lineStrong },
  current: {},
});

export type DotTone =
  | "green"
  | "yellow"
  | "blue"
  | "red"
  | "purple"
  | "accent"
  | "faint"
  | "line"
  | "current";

/**
 * A plain coloured dot for any state that is not a session's run state
 * (StatusDot owns those, with their breathing): a check, a PR, a sandbox,
 * a presence, a legend swatch. One size scale and one tone list, so the
 * same meaning draws the same dot from list to list. `sm` is 6px (inline
 * with meta text), `md` 8px (a row's leading dot), `badge` 10px (pinned to
 * an avatar's corner; give it a ring in the surface's colour via className).
 * `hollow` draws the tone as a 2px ring rather than a fill, for a presence
 * that is away.
 */
export function Dot({
  tone,
  size = "md",
  hollow = false,
  title,
  className,
  xstyle,
  style,
}: {
  tone: DotTone;
  size?: "sm" | "md" | "badge";
  hollow?: boolean;
  title?: string;
  /** StyleX merged after the primitive's own styles in one call, so it wins
   *  by argument order. Never pass StyleX through `className`. */
  xstyle?: Styles;
  className?: string;
  /** For a data colour no tone names (a chart series, a repo's hue): pass
   *  `tone="current"` and set `color` here. */
  style?: React.CSSProperties;
}) {
  return (
    <span
      aria-hidden={title ? undefined : true}
      title={title}
      {...sx(
        [
          toneDot.dot,
          toneDot[size],
          toneDot[tone],
          hollow && [toneInk[tone], toneDot.hollow],
          xstyle,
        ],
        className,
        style,
      )}
    />
  );
}
