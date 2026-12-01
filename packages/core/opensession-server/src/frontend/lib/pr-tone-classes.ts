import * as stylex from "@stylexjs/stylex";
import type { StyleXStyles } from "@stylexjs/stylex";
import type { GitDotTone } from "./pr-git-tasks";
import type { PrTone } from "./pr-refs";
import type { checkClass } from "./pr-status-derive";
import type { DotTone } from "../ui/status";
import { classString } from "../ui/sx";
import {
  color,
  controlHeight,
  corner,
  geometry,
  media,
  motion,
  radius,
  space,
  stroke,
  text,
  tint,
  weight,
} from "../ui/tokens.stylex";
import { prScale } from "./prs.stylex";

/**
 * The shared vocabulary of the PR surfaces, as StyleX.
 *
 * The tone lookups return a whole style per tone rather than a class built
 * from a fragment at render time, so nothing here can be orphaned. The row
 * styles are here because two surfaces render the same git-status row from
 * different components: the review canvas (pr/GitStatus.tsx) and the
 * workspace panel (WorkspaceInfo.tsx). A shared style keeps them one thing.
 *
 * Exports another area still composes as a class string (`GIT_ROW`,
 * `PR_STATE_TEXT`, `prChipClass`) are `classString(...)` of the same styles.
 */

/** The small state dot on a git-status row, as a `<Dot size="sm">` tone: a
 *  state dot, not a step marker, so a stack of them doesn't read as a
 *  checklist that never completes. `muted` is the faint ink. */
export const GIT_DOT_TONE: Record<GitDotTone, DotTone> = {
  green: "green",
  yellow: "yellow",
  red: "red",
  blue: "blue",
  purple: "purple",
  muted: "faint",
};

/** A pulse that keeps breathing under reduced motion: spread it with
 *  `data-pulse`, which base-theme.css hands its duration back to. */
const pulse = stylex.keyframes({ "50%": { opacity: 0.5 } });

export const gitStyles = stylex.create({
  row: {
    display: "flex",
    alignItems: "center",
    gap: space.s8,
    paddingInline: space.s8,
    paddingBlock: space.s4,
    fontSize: text.label,
    color: color.fg,
  },
  label: {
    flex: 1,
    overflow: "hidden",
    textOverflow: "ellipsis",
  },
  /** Follow-up line under the rows. Carries no colour: the caller adds the
   *  faint ink ("Asked … ✓") or red (an error). */
  note: {
    paddingTop: space.s2,
    paddingBottom: space.s6,
    paddingLeft: space.s20,
    fontSize: text.meta,
    fontWeight: weight.regular,
  },
});

export const GIT_ROW = classString(gitStyles.row);
export const GIT_LABEL = classString(gitStyles.label);
export const GIT_NOTE = classString(gitStyles.note);

/** pr-status-derive.ts keeps its rank union private; read it off the function. */
type CheckRank = ReturnType<typeof checkClass>;

const checkInk = stylex.create({
  success: { color: color.green },
  failure: { color: color.red },
  pending: { color: color.yellow },
});

/** Ink for a check's mark and its rollup count. `check-neutral` keeps
 *  inheriting the row's colour. */
export const CHECK_TEXT: Record<CheckRank, StyleXStyles | null> = {
  "check-success": checkInk.success,
  "check-failure": checkInk.failure,
  "check-pending": checkInk.pending,
  "check-neutral": null,
};

/** A pending check's mark breathes; it carries `data-pulse` so reduced
 *  motion keeps it. */
export const pulseStyles = stylex.create({
  live: {
    animationName: pulse,
    animationDuration: motion.pulse,
    animationTimingFunction: "ease-in-out",
    animationIterationCount: "infinite",
  },
});

/* ── PR status strip ─────────────────────────────────────────────────────
 *
 * The strip (PrStatusBar) and the series rows under it (PrSeriesRows) are one
 * subtree rendered from two components, so their vocabulary lives here.
 *
 * Two ancestors reach in: the phone bottom sheet (`.viewer-panel`) and the
 * session header's actions (`.viewer-header-actions`). Both belong to
 * components this family does not own, so their overrides stay ancestor
 * conditions on the strip's own styles.
 */
export const prBarStyles = stylex.create({
  /** The strip: one row of status atop the workspace panel. It is a plate
   *  rather than a band (the panel wraps it in PANEL_PR_PLATE). A container,
   *  so the actions can drop their labels when the panel is dragged narrow:
   *  the panel is resizable, so its width is not a function of the viewport.
   *
   *  The markup keeps the bare `pr-bar` class as a hook (base-platform.css
   *  names it), and where the strip tops a pane it also wears `wco-chrome`,
   *  which makes the row draggable in the desktop shell. */
  bar: {
    containerType: "inline-size",
    display: "flex",
    minHeight: {
      default: geometry.desktopHeaderHeight,
      [media.phone]: {
        default: geometry.desktopHeaderHeight,
        ":is(.viewer-panel *)": space.s48,
      },
    },
    alignItems: "center",
    gap: space.s10,
    paddingInline: {
      default: space.s12,
      [media.phone]: { default: space.s12, ":is(.viewer-panel *)": space.s14 },
    },
    paddingBlock: space.s8,
  },
  /** A session that shipped one feature as several PRs: the primary strip
   *  plus a row per sibling, as one continuous block of status. */
  stack: { display: "flex", minWidth: 0, flexDirection: "column" },
  /** First-load placeholder ("Checking status…") so the strip holds its place
   *  instead of popping in once /pr and /git-status resolve. */
  checking: {
    fontSize: text.label,
    fontWeight: weight.strong,
    color: color.dim,
  },
  /** The headline: the one derived line the strip is for. */
  state: {
    cursor: "pointer",
    overflow: "hidden",
    borderRadius: radius.sm,
    ["cornerShape"]: corner.squircle,
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
    fontSize: text.label,
    fontWeight: weight.strong,
    textDecorationLine: {
      default: "none",
      ":hover": { default: "none", [media.hover]: "underline" },
    },
  },
  error: {
    maxWidth: prScale.barError,
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
    fontSize: text.meta,
    fontWeight: weight.regular,
    color: color.red,
  },
  /** Compact chip + primary action in the session header, shown while the
   *  workspace panel is closed. */
  head: {
    display: "flex",
    minWidth: 0,
    alignItems: "center",
    gap: space.s8,
    marginInline: {
      default: null,
      ":is(.viewer-header-actions *)": space.s6,
    },
  },
  /** The header's error line is tighter than the strip's: the header has a
   *  title to leave room for. */
  headError: {
    maxWidth: prScale.headError,
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
    fontSize: text.meta,
    fontWeight: weight.regular,
    color: color.red,
  },
});

const band = stylex.create({
  green: { backgroundColor: color.greenSoft },
  purple: { backgroundColor: tint.purple10 },
  red: { backgroundColor: color.redSoft },
  yellow: { backgroundColor: tint.yellow10 },
  // The plate fill its neighbours in the panel wear (`--bg-panel` is
  // re-pointed inside the column), so a strip with nothing to report sits in
  // the same family as the sections under it.
  muted: { backgroundColor: color.panel },
  greenLight: { backgroundColor: tint.green10 },
  redLight: { backgroundColor: tint.red10 },
});

/** The strip's tone band. Purple and yellow have no soft token and mix from
 *  their own variable, so both themes re-tint. */
export const PR_BAR_BG: Record<PrTone, StyleXStyles> = {
  green: band.green,
  purple: band.purple,
  red: band.red,
  yellow: band.yellow,
  muted: band.muted,
};

/** The same band in the workspace summary card, where it plates the PR rows
 *  rather than spanning a pane. `muted` carries no fill, and green and red
 *  drop to a lighter mix because the card sits on the popup's raised
 *  surface. */
export const PR_SUMMARY_BAND_BG: Record<PrTone, StyleXStyles | null> = {
  green: band.greenLight,
  purple: band.purple,
  red: band.redLight,
  yellow: band.yellow,
  muted: null,
};

const stateInk = stylex.create({
  green: { color: color.green },
  purple: { color: color.purple },
  red: { color: color.red },
  yellow: { color: color.yellow },
  muted: { color: color.dim },
  fg: { color: color.fg },
});

/** Ink for the headline and for a series row's state. */
export const PR_STATE_INK: Record<PrTone, StyleXStyles> = {
  green: stateInk.green,
  purple: stateInk.purple,
  red: stateInk.red,
  yellow: stateInk.yellow,
  muted: stateInk.muted,
};

/** The same ink as class strings, for other areas that compose them. */
export const PR_STATE_TEXT: Record<PrTone, string> = {
  green: classString(stateInk.green),
  purple: classString(stateInk.purple),
  red: classString(stateInk.red),
  yellow: classString(stateInk.yellow),
  muted: classString(stateInk.muted),
};

/** The same headline inside the strip, where the state is already carried by
 *  the band behind it, the chip and the action. A settled reading keeps the
 *  panel's own ink instead of repeating it a fourth time; a state that wants
 *  the reader (a conflict, a failing check) keeps the tone in the words. */
export const PR_BAR_STATE_INK: Record<PrTone, StyleXStyles> = {
  ...PR_STATE_INK,
  green: stateInk.fg,
  purple: stateInk.fg,
};

/** Where a PR chip is drawn as inert text rather than as its own control:
 *  `row` a sibling chip inside a series row (the whole row is the target),
 *  `card` the link a hover card ends on. */
type ChipSize = "row" | "card";

const chip = stylex.create({
  base: {
    display: "inline-flex",
    alignItems: "center",
    gap: space.s2,
    whiteSpace: "nowrap",
    borderStyle: "solid",
    borderWidth: stroke.hairline,
    fontWeight: weight.strong,
    fontVariantNumeric: "tabular-nums",
    textDecorationLine: "none",
    transitionProperty: "background-color",
    transitionTimingFunction: motion.ease,
    transitionDuration: motion.micro,
  },
  // Inert markup inside the row button: the whole row is the target.
  row: {
    minHeight: prScale.chipRow,
    cursor: "inherit",
    borderRadius: radius.md,
    ["cornerShape"]: corner.squircle,
    paddingInline: space.s8,
    fontSize: text.label,
  },
  // A hover card's footer. Sized and rounded to the action that can sit
  // beside it, which is a <Button size="sm">: 26px and a pill.
  card: {
    minHeight: controlHeight.sm,
    flexShrink: 0,
    cursor: "pointer",
    borderRadius: radius.pill,
    paddingInline: space.s10,
    fontSize: text.label,
  },
  muted: {
    borderColor: color.line,
    backgroundColor: color.control,
    color: color.dim,
  },
  green: {
    borderColor: tint.green22,
    backgroundColor: color.control,
    color: color.green,
  },
  purple: {
    borderColor: tint.purple22,
    backgroundColor: color.control,
    color: color.purple,
  },
  red: {
    borderColor: tint.red22,
    backgroundColor: color.control,
    color: color.red,
  },
  yellow: {
    borderColor: tint.yellow22,
    backgroundColor: color.control,
    color: color.yellow,
  },
  // Unlike a row's chip, a card's is the link itself, so it answers the
  // pointer. Mixed from its own ink so a green chip washes green.
  answers: {
    backgroundColor: {
      default: color.control,
      ":hover": { default: color.control, [media.hover]: prScale.current10 },
      ":active": prScale.current16,
    },
  },
});

/** Toned ink and edge, no fill: on a plain row or a popup's surface a tinted
 *  fill reads as a badge and out-shouts the state beside it. */
export function prChipStyles(tone: PrTone, size: ChipSize) {
  return [
    chip.base,
    chip[size],
    chip[tone],
    size === "card" && chip.answers,
  ] as const;
}

export function prChipClass(tone: PrTone, size: ChipSize): string {
  return classString(prChipStyles(tone, size));
}

/** Sibling PRs in the header's overflow menu: a `<Dot size="sm">` in each
 *  PR's own tone. */
export const PR_DOT_TONE: Record<PrTone, DotTone> = {
  green: "green",
  purple: "purple",
  red: "red",
  yellow: "yellow",
  muted: "faint",
};

/** A series row: repo · number · title · state. It repeats the primary row
 *  one weight down and paints the whole row in its own state colour. */
export const prSeriesStyles = stylex.create({
  row: {
    display: "flex",
    minHeight: controlHeight.lg,
    alignItems: "center",
    gap: space.s2,
    borderTopStyle: "solid",
    borderTopWidth: stroke.hairline,
    borderTopColor: color.divider,
    paddingRight: space.s8,
  },
  /** The row's own button: a bare ListRow wearing ListRow's wash. */
  main: {
    display: "flex",
    width: "100%",
    minWidth: 0,
    minHeight: { default: null, [media.phone]: controlHeight.touch },
    flex: 1,
    alignItems: "center",
    gap: space.s8,
    borderRadius: 0,
    paddingInline: space.s12,
    paddingBlock: space.s4,
    textAlign: "left",
    fontSize: text.label,
    backgroundColor: {
      default: null,
      ":hover": { default: null, [media.hover]: color.hover },
    },
    transitionProperty:
      "color, background-color, border-color, outline-color, text-decoration-color, fill, stroke",
    transitionDuration: motion.micro,
    transitionTimingFunction: motion.ease,
  },
  /** The title takes what's left and gives it up first: the state on the
   *  right is the part you scan for. */
  title: {
    minWidth: 0,
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
    color: color.dim,
  },
  state: {
    marginLeft: "auto",
    flexShrink: 0,
    whiteSpace: "nowrap",
    fontSize: text.label,
    fontWeight: weight.strong,
  },
  /** The bar above a multi-repo session's PR panel that holds its review
   *  target picker. */
  repoTabs: {
    display: "flex",
    gap: space.s4,
    overflowX: "auto",
    borderBottomStyle: "solid",
    borderBottomWidth: stroke.hairline,
    borderBottomColor: color.divider,
    paddingInline: space.s12,
    paddingBlock: space.s8,
  },
});

export const PR_ROW_BG: Record<PrTone, StyleXStyles> = PR_BAR_BG;

/** A preview mark (the globe beside a PR): a 26px glyph button that washes in
 *  its own ink under the pointer and takes a hair of scale on press, which
 *  is what makes a small target feel like it answered. */
export const markStyles = stylex.create({
  mark: {
    display: "grid",
    width: controlHeight.sm,
    height: controlHeight.sm,
    placeItems: "center",
    borderRadius: radius.md,
    ["cornerShape"]: corner.squircle,
    textDecorationLine: "none",
  },
  live: {
    backgroundColor: {
      default: null,
      ":hover": { default: null, [media.hover]: prScale.current22 },
      ":active": tint.current34,
    },
    scale: { default: null, ":active": motion.pressScale },
  },
  inert: { cursor: "default" },
  green: { color: color.green },
  yellow: { color: color.yellow },
});
