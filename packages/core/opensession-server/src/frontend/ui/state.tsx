import * as React from "react";
import * as stylex from "@stylexjs/stylex";
import type { StyleXStyles } from "@stylexjs/stylex";
import {
  IconInfoCircle,
  IconWarningTriangle,
  IconX,
} from "../components/icons";
import { cn } from "./cn";
import { SELECTABLE } from "./dialog-styles";
import { focusStyles } from "./focus-styles";
import { emptyArtMarker } from "./markers.stylex";
import { SettingsAsPage } from "./settings-as-page";
import { PageLoader } from "./page-loader";
import { Spinner } from "./spinner";
import { sx, type LayoutStyles, type Styles } from "./sx";
import {
  color,
  corner,
  geometry,
  leading,
  media,
  motion,
  opacity,
  radius,
  shadow,
  space,
  text,
  weight,
} from "./tokens.stylex";

/**
 * Async-state primitives — one language for "nothing here yet", "fetching"
 * and "that went wrong".
 *
 * These three states were saying the same thing four different ways: the
 * `.loading`/`.empty` classes (centred, faint, 40px of air), one-off inline
 * divs (`px-4 py-3 text-dim text-supporting`), the `.form-error` box, and
 * bespoke bordered panels. Same meaning, four appearances — so a surface
 * looked different depending on which one its author reached for.
 *
 * The shapes are unchanged; what's shared now is the vocabulary:
 *
 *  - `placement` decides the frame, not the meaning. A state that stands in
 *    for a whole region gets air and centring (`block`); one standing in for
 *    a card draws that card's surface (`card`); one living *inside* a card's
 *    row list just takes the row's padding and stays left-aligned (`row`), so
 *    it lines up with the rows it replaces instead of floating in the middle.
 *  - loading is the quietest register, and its mark follows the placement: a
 *    `block` stands in for a whole region and wears the larger waiting ring
 *    (`PageLoader`), while a `row` or `card` uses the smaller `Spinner`. Never
 *    the PixelSpinner, which means a model is generating,
 *    empty sits one step up (dim, with an optional title/icon/action when
 *    there's something to *do* about it), and alerts are the only state that
 *    gets a surface and a hue.
 *  - a mark is what waiting looks like when the shape ISN'T known. When it is,
 *    prefer a ghost (`Skeleton` and the shapes built on it): a label with a
 *    spinner says the app is busy, while rows in the shape of the rows that
 *    are coming say what is arriving and land it without moving the page.
 *
 * So `LoadingState` is for a thing WORKING — a probe, a sign-in being
 * prepared, a save — and a skeleton is for content ARRIVING. Reach for the
 * mark only when there is no shape to stand in for.
 *
 * `ui/notice.tsx` (ErrorNotice + its own LoadingState) is the earlier, partial
 * take on this; prefer these.
 */

/** Where the state sits — decides padding, alignment and whether it draws its
 * own surface. Never the meaning: the same state reads the same everywhere. */
export type StatePlacement =
  | "block"
  | "pane"
  | "card"
  | "row"
  | "page"
  | "popup";

/** A tone's ink at a fixed strength over whatever is behind it. */
const ink = (c: string, pct: number) =>
  `color-mix(in oklab, ${c} ${pct}%, transparent)`;

const pulse = stylex.keyframes({ "50%": { opacity: 0.5 } });

// A ghost holds its place before it shows itself: `both` keeps it at 0%
// opacity through the delay, so the shape reserves its height from the first
// paint and only a wait long enough to notice ever shows it.
const ghostIn = stylex.keyframes({ from: { opacity: 0 }, to: { opacity: 1 } });

// A page's empty sheets arrive as one stack and fan apart, so the picture
// lands as a small gesture rather than appearing whole.
const fanBack = stylex.keyframes({
  from: { opacity: 0, transform: `translateX(${space.s20}) rotate(0deg)` },
});
const fanFront = stylex.keyframes({
  from: { opacity: 0, transform: `translateY(${space.s4}) rotate(0deg)` },
});
// The chart picture's trend line draws itself once the sheets have landed.
const drawLine = stylex.keyframes({ from: { strokeDashoffset: 1 } });
const growBar = stylex.keyframes({ from: { transform: "scaleY(0.2)" } });

// A conversation's bubbles rise into place, the reply a beat behind.
const rise = stylex.keyframes({
  from: { opacity: 0, transform: `translateY(${space.s8}) rotate(0deg)` },
});

const styles = stylex.create({
  // Stands in for a whole region: the `.loading`/`.empty` look (40px of air,
  // centred) so it reads as "this area is empty", not "this row is".
  block: {
    display: "flex",
    flexDirection: "column",
    alignItems: "center",
    justifyContent: "center",
    gap: space.s8,
    paddingBlock: space.s40,
    textAlign: "center",
  },
  // Fills a pane (a side panel tab, the session pane, a database's table):
  // the block's look, centred in the whole pane at one minimum height and
  // one inset, so every tab of the side panel holds its state at the same
  // place.
  pane: {
    display: "flex",
    flexGrow: 1,
    flexDirection: "column",
    alignItems: "center",
    justifyContent: "center",
    gap: space.s8,
    height: "100%",
    minHeight: geometry.paneEmptyMinHeight,
    paddingBlock: space.s40,
    paddingInline: space.s24,
    textAlign: "center",
  },
  // Stands in for a card: borrows SettingCard's surface so the page's rhythm
  // survives the emptiness.
  card: {
    borderRadius: radius.xxl,
    ["cornerShape"]: corner.squircle,
    backgroundColor: color.settingsPlate,
    paddingInline: space.s20,
    paddingBlock: space.s16,
  },
  // Lives inside a card's row list: matches SettingRow's padding so it lands
  // on the same left edge as the rows it replaces.
  row: { paddingInline: space.s20, paddingBlock: space.s16 },

  // Stands in for a whole page: rests a little above the middle, as a page
  // would read if it had one thing on it, and leads with a picture of what
  // will fill it rather than a lone glyph.
  page: {
    display: "flex",
    flexDirection: "column",
    alignItems: "center",
    paddingTop: geometry.emptyPageTop,
    paddingBottom: space.s40,
    paddingInline: space.s20,
    textAlign: "center",
  },
  // The page's picture in a popover (the bell's inbox): nothing above it
  // to balance, so it sits in the middle of the box it fills.
  popup: {
    display: "flex",
    flexGrow: 1,
    flexDirection: "column",
    alignItems: "center",
    justifyContent: "center",
    paddingBlock: space.s40,
    paddingInline: space.s20,
    textAlign: "center",
  },
  art: {
    position: "relative",
    flexShrink: 0,
    width: geometry.emptyArtWidth,
    height: geometry.emptyArtHeight,
    marginBottom: space.s20,
  },
  sheet: {
    position: "absolute",
    display: "flex",
    flexDirection: "column",
    gap: geometry.emptySheetBarGap,
    width: geometry.emptySheetWidth,
    height: geometry.emptySheetHeight,
    padding: geometry.emptySheetPad,
    borderRadius: radius.md,
    ["cornerShape"]: corner.squircle,
    backgroundColor: color.popup,
    boxShadow: shadow.ringSm,
    transformOrigin: "50% 100%",
    animationDuration: motion.long,
    animationTimingFunction: motion.toastEase,
    animationFillMode: "backwards",
    transitionProperty: { default: "transform", [media.reducedMotion]: "none" },
    transitionDuration: motion.long,
    transitionTimingFunction: motion.toastEase,
  },
  sheetBack: {
    left: 0,
    top: space.s6,
    transform: {
      default: "rotate(-7deg)",
      [stylex.when.ancestor(":hover", emptyArtMarker)]: {
        default: null,
        [media.hover]: `translateX(calc(-1 * ${space.s4})) rotate(-11deg)`,
      },
    },
    animationName: { default: fanBack, [media.reducedMotion]: "none" },
  },
  sheetFront: {
    right: 0,
    top: 0,
    transform: {
      default: "rotate(3deg)",
      [stylex.when.ancestor(":hover", emptyArtMarker)]: {
        default: null,
        [media.hover]: `translate(${space.s4}, calc(-1 * ${space.s2})) rotate(6deg)`,
      },
    },
    animationName: { default: fanFront, [media.reducedMotion]: "none" },
  },
  // The conversation picture: a message, and a reply landing on it.
  artChat: {
    width: geometry.emptyChatArtWidth,
    height: geometry.emptyChatArtHeight,
  },
  chatBubble: {
    position: "absolute",
    display: "flex",
    alignItems: "center",
    gap: space.s8,
    width: geometry.emptyBubbleWidth,
    paddingBlock: space.s10,
    paddingInline: space.s12,
    borderRadius: radius.lg,
    ["cornerShape"]: corner.squircle,
    boxShadow: shadow.ringSm,
    animationName: { default: rise, [media.reducedMotion]: "none" },
    animationDuration: motion.long,
    animationTimingFunction: motion.toastEase,
    animationFillMode: "backwards",
    transitionProperty: { default: "transform", [media.reducedMotion]: "none" },
    transitionDuration: motion.long,
    transitionTimingFunction: motion.toastEase,
  },
  bubbleLines: {
    display: "flex",
    flexDirection: "column",
    flexGrow: 1,
    gap: geometry.emptySheetBarGap,
  },
  // Theirs: on the left, its tail corner at the bottom left.
  bubbleIn: {
    left: 0,
    top: 0,
    backgroundColor: color.popup,
    borderBottomLeftRadius: radius.xs,
    transformOrigin: "0% 100%",
    transform: {
      default: "rotate(-4deg)",
      [stylex.when.ancestor(":hover", emptyArtMarker)]: {
        default: null,
        [media.hover]: `translate(calc(-1 * ${space.s4}), calc(-1 * ${space.s2})) rotate(-6deg)`,
      },
    },
  },
  // Yours: on the right, overlapping the message's foot, in the accent's
  // soft wash laid over the popup surface so the message under it does not
  // show through. It arrives a beat later, lifted a little higher.
  bubbleOut: {
    right: 0,
    bottom: 0,
    backgroundColor: color.popup,
    backgroundImage: `linear-gradient(${color.accentSoft}, ${color.accentSoft})`,
    boxShadow: shadow.ringMd,
    color: color.accentInk,
    borderBottomRightRadius: radius.xs,
    transformOrigin: "100% 100%",
    animationDelay: motion.micro,
    transform: {
      default: "rotate(3deg)",
      [stylex.when.ancestor(":hover", emptyArtMarker)]: {
        default: null,
        [media.hover]: `translate(${space.s4}, ${space.s2}) rotate(5deg)`,
      },
    },
  },
  bubbleOutBar: { backgroundColor: ink(color.accent, 30) },
  sheetBar: {
    flexShrink: 0,
    height: geometry.emptySheetBar,
    borderRadius: radius.pill,
    backgroundColor: color.hover,
  },
  // The chart picture: a bar chart card behind a stat tile with its trend.
  sheetBars: {
    display: "flex",
    flexGrow: 1,
    alignItems: "flex-end",
    gap: space.s4,
    paddingTop: space.s4,
  },
  sheetColumn: {
    flexShrink: 0,
    width: space.s4,
    borderRadius: radius.xs,
    backgroundColor: color.hover,
    transformOrigin: "50% 100%",
    animationName: { default: growBar, [media.reducedMotion]: "none" },
    animationDuration: motion.long,
    animationTimingFunction: motion.toastEase,
    animationFillMode: "backwards",
  },
  columnHeight: (height: string, index: number) => ({
    height,
    animationDelay: `calc(${motion.standard} + ${index * 40}ms)`,
  }),
  sheetValue: {
    flexShrink: 0,
    width: "70%",
    height: space.s8,
    borderRadius: radius.pill,
    backgroundColor: ink(color.fg, 16),
  },
  sheetTrend: {
    display: "block",
    flexGrow: 1,
    width: "100%",
    minHeight: 0,
    overflow: "visible",
    color: color.blue,
  },
  trendWash: { stopColor: "currentColor" },
  washTop: { stopOpacity: 0.22 },
  washBottom: { stopOpacity: 0 },
  trendLine: {
    fill: "none",
    stroke: "currentColor",
    strokeWidth: 1.75,
    strokeLinecap: "round",
    strokeLinejoin: "round",
    strokeDasharray: 1,
    animationName: { default: drawLine, [media.reducedMotion]: "none" },
    animationDuration: motion.long,
    animationTimingFunction: motion.ease,
    animationDelay: motion.standard,
    animationFillMode: "backwards",
  },
  trendDot: { fill: "currentColor" },
  sheetGlyph: {
    position: "absolute",
    right: space.s8,
    bottom: space.s8,
    display: "flex",
    color: color.faint,
  },
  pageTitle: {
    fontSize: text.body,
    fontWeight: weight.medium,
    lineHeight: leading.tight,
    color: color.dim,
  },
  pageBody: {
    marginTop: space.s4,
    maxWidth: geometry.emptyPageMeasure,
    fontSize: text.label,
    lineHeight: leading.snug,
    color: color.faint,
    textWrap: "balance",
  },
  actionPage: { marginTop: space.s16 },

  emptyIcon: { color: color.faint },
  emptyTitle: {
    fontSize: text.label,
    fontWeight: weight.medium,
    color: color.fg,
  },
  emptyBody: {
    fontSize: text.label,
    fontWeight: weight.regular,
    lineHeight: leading.snug,
    color: color.dim,
  },
  // A centered block: balanced lines, so the last one is never a lone word.
  measure: { maxWidth: "46ch", textWrap: "balance" },
  actionBlock: { marginTop: space.s4 },
  actionInline: { marginTop: space.s8 },
  loadingLabel: {
    display: "inline-flex",
    alignItems: "center",
    gap: space.s8,
    fontSize: text.label,
    fontWeight: weight.regular,
    color: color.faint,
  },
  loadingLabelFit: { maxWidth: "100%" },
  dim: { color: color.dim },

  // The delay sits on the outside and the breath on the inside: both
  // animate opacity, so they cannot share an element.
  ghostFrame: {
    animationName: ghostIn,
    animationDuration: motion.standard,
    animationTimingFunction: motion.ease,
    animationDelay: motion.ghostDelay,
    animationFillMode: "both",
  },
  ghost: {
    animationName: pulse,
    animationDuration: motion.breath,
    animationTimingFunction: motion.breathEase,
    animationIterationCount: "infinite",
  },
  bar: {
    height: space.s12,
    borderRadius: radius.sm,
    ["cornerShape"]: corner.squircle,
    backgroundColor: color.hover,
  },
  barSupporting: { marginTop: space.s8, height: space.s10 },
  /** A stat tile's figure: the stat type's cap height, under its label. */
  barFigure: {
    marginTop: space.s8,
    height: space.s24,
    borderRadius: radius.md,
  },
  barWidth: (width: string) => ({ width }),

  column: { display: "flex", flexDirection: "column" },
  cardsGap: { gap: space.s6 },
  bareGap: { gap: space.s2 },
  ghostCard: {
    borderRadius: radius.control,
    ["cornerShape"]: corner.squircle,
    borderWidth: geometry.hairline,
    borderStyle: "solid",
    borderColor: color.line,
    backgroundColor: color.panel,
    paddingInline: space.s14,
    paddingBlock: geometry.ghostCardPadBlock,
  },
  ghostRow: {
    paddingInline: space.s14,
    paddingBlock: geometry.ghostRowPadBlock,
  },
  // A list in a page's column: it runs past the content edge by the rows'
  // own inset, as the page's lists do (PR_LIST, Archived), so a ghost's text
  // sits on the edge the section labels and the title share.
  pageList: { marginInline: `calc(-1 * ${space.s12})` },
  pageRow: { paddingInline: space.s12 },
  // A list in a sidebar: the Sessions sidebar's row geometry, so every
  // sidebar waits in rows the size of the ones that are coming.
  sidebarList: { paddingBlock: space.s8 },
  sidebarRow: {
    paddingInline: { default: space.s10, [media.phone]: space.s8 },
    paddingBlock: { default: space.s8, [media.phone]: space.s12 },
  },
  ghostRowDivided: {
    borderTopWidth: geometry.hairline,
    borderTopStyle: "solid",
    borderTopColor: color.line,
  },
  turn: {
    marginInline: "auto",
    marginBottom: geometry.turnGap,
    display: "flex",
    width: "100%",
    maxWidth: geometry.sessionColumn,
    flexDirection: "column",
  },
  turnLines: { gap: space.s10 },
  bubble: (height: string, width: string) => ({ height, width }),
  bubbleBar: {
    alignSelf: "flex-end",
    borderRadius: radius.lg,
  },

  plain: {
    display: "flex",
    alignItems: "center",
    gap: space.s8,
    fontSize: text.label,
    fontWeight: weight.regular,
    color: color.dim,
  },
  shrinkable: { minWidth: 0 },
  noShrink: { flexShrink: 0 },
  plainTitle: { fontWeight: weight.medium, color: color.fg },
  plainRetry: {
    flexShrink: 0,
    whiteSpace: "nowrap",
    borderRadius: radius.sm,
    ["cornerShape"]: corner.squircle,
    fontWeight: weight.medium,
    color: color.fg,
    textUnderlineOffset: geometry.underlineOffset,
    textDecorationLine: {
      default: null,
      ":hover": { default: null, [media.hover]: "underline" },
    },
  },
  dismiss: {
    position: "relative",
    display: "flex",
    width: space.s24,
    height: space.s24,
    flexShrink: 0,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: radius.pill,
    "::before": {
      content: "''",
      position: "absolute",
      inset: `calc(-1 * ${space.s8})`,
    },
  },
  plainDismiss: {
    marginInlineStart: "auto",
    color: {
      default: color.faint,
      ":hover": { default: null, [media.hover]: color.fg },
    },
    transitionProperty:
      "color, background-color, border-color, outline-color, text-decoration-color, fill, stroke",
    transitionDuration: motion.micro,
    transitionTimingFunction: motion.ease,
  },

  box: {
    display: "flex",
    alignItems: "flex-start",
    gap: space.s8,
    borderRadius: radius.md,
    ["cornerShape"]: corner.squircle,
    borderWidth: geometry.hairline,
    borderStyle: "solid",
    paddingInline: space.s12,
    paddingBlock: space.s10,
    fontSize: text.label,
    lineHeight: leading.label,
  },
  error: {
    borderColor: ink(color.red, 40),
    backgroundColor: color.redSoft,
    color: color.red,
  },
  warn: {
    borderColor: ink(color.yellow, 40),
    backgroundColor: color.yellowSoft,
    color: color.yellow,
  },
  info: {
    borderColor: ink(color.blue, 40),
    backgroundColor: color.blueSoft,
    color: color.blue,
  },
  errorInk: { color: color.red },
  warnInk: { color: color.yellow },
  infoInk: { color: color.blue },
  pressable: { cursor: "pointer" },
  boxBody: { minWidth: 0, flex: "1 1 0%" },
  boxTitle: { fontWeight: weight.medium },
  boxTitled: { marginTop: space.s2, opacity: opacity.secondary },
  boxRetry: {
    flexShrink: 0,
    alignSelf: "center",
    whiteSpace: "nowrap",
    fontSize: text.label,
    fontWeight: weight.medium,
    textDecorationLine: "underline",
    textUnderlineOffset: geometry.underlineOffset,
  },
  // Visually 24px so it sits inside the box's 10px padding; the
  // pseudo-element takes the hit area out to 40px.
  boxDismiss: { marginInlineEnd: `calc(-1 * ${space.s4})` },
  fades: {
    opacity: {
      default: opacity.glyphOnTone,
      ":hover": { default: null, [media.hover]: 1 },
    },
    transitionProperty: "opacity",
    transitionDuration: motion.micro,
    transitionTimingFunction: motion.ease,
  },
  fadesMore: {
    opacity: {
      default: opacity.glyphMuted,
      ":hover": { default: null, [media.hover]: 1 },
    },
  },
});

const placements = {
  block: styles.block,
  pane: styles.pane,
  card: styles.card,
  row: styles.row,
  page: styles.page,
  popup: styles.popup,
} satisfies Record<StatePlacement, StyleXStyles>;

const FRONT_BARS = ["72%", "52%", "80%", "38%"];
const BACK_BARS = ["64%", "84%", "46%", "70%", "30%"];
// The front sheet covers the back one's right half, so the columns that
// show are the tall, uneven ones.
const CHART_COLUMNS = ["58%", "88%", "46%", "74%", "64%"];
// A rising trend with a dip, in a 44 by 30 box: the shape of a good year.
const TREND = "M1 25 L8 22 L15 23.5 L22 16 L29 17.5 L36 10 L42 5";

/** What a page's empty picture shows: sheets of paper for a page of
 *  things (reports, notes), a small dashboard for a page of numbers. */
export type EmptyArtKind = "sheets" | "chart" | "conversation";

/** A bar chart card behind a stat tile and its trend line: a dashboard
 *  that has not got its numbers yet. */
function ChartArt() {
  const wash = React.useId();
  return (
    <div aria-hidden {...stylex.props(styles.art)}>
      <div {...stylex.props(styles.sheet, styles.sheetBack)}>
        <div {...stylex.props(styles.sheetBar, styles.barWidth("56%"))} />
        <div {...stylex.props(styles.sheetBars)}>
          {CHART_COLUMNS.map((h, i) => (
            <div
              key={h}
              {...stylex.props(styles.sheetColumn, styles.columnHeight(h, i))}
            />
          ))}
        </div>
      </div>
      <div {...stylex.props(styles.sheet, styles.sheetFront)}>
        <div {...stylex.props(styles.sheetBar, styles.barWidth("46%"))} />
        <div {...stylex.props(styles.sheetValue)} />
        <svg viewBox="0 0 44 30" {...stylex.props(styles.sheetTrend)}>
          <defs>
            <linearGradient id={wash} x1="0" x2="0" y1="0" y2="1">
              <stop
                offset="0%"
                {...stylex.props(styles.trendWash, styles.washTop)}
              />
              <stop
                offset="100%"
                {...stylex.props(styles.trendWash, styles.washBottom)}
              />
            </linearGradient>
          </defs>
          <path d={`${TREND} L42 30 L1 30 Z`} fill={`url(#${wash})`} />
          <path d={TREND} pathLength={1} {...stylex.props(styles.trendLine)} />
          <circle cx={42} cy={5} r={2.25} {...stylex.props(styles.trendDot)} />
        </svg>
      </div>
    </div>
  );
}

/** Two sheets of paper, the feature's glyph on the front one: a picture of
 *  the thing that will fill the page. Decorative, so hidden from readers. */
function EmptyArt({ icon }: { icon?: React.ReactNode }) {
  return (
    <div aria-hidden {...stylex.props(styles.art)}>
      <div {...stylex.props(styles.sheet, styles.sheetBack)}>
        {BACK_BARS.map((w) => (
          <div key={w} {...stylex.props(styles.sheetBar, styles.barWidth(w))} />
        ))}
      </div>
      <div {...stylex.props(styles.sheet, styles.sheetFront)}>
        {FRONT_BARS.map((w) => (
          <div key={w} {...stylex.props(styles.sheetBar, styles.barWidth(w))} />
        ))}
        {icon && <span {...stylex.props(styles.sheetGlyph)}>{icon}</span>}
      </div>
    </div>
  );
}

const IN_BARS = ["82%", "56%", "70%"];
const OUT_BARS = ["100%", "62%"];

/** Two message bubbles, theirs and a reply landing on it, with the feature's
 *  glyph at the end of the reply: a picture of a conversation, for pages a
 *  conversation fills (Support). Decorative, so hidden from readers. */
function ChatArt({ icon }: { icon?: React.ReactNode }) {
  return (
    <div aria-hidden {...stylex.props(styles.art, styles.artChat)}>
      <div {...stylex.props(styles.chatBubble, styles.bubbleIn)}>
        <div {...stylex.props(styles.bubbleLines)}>
          {IN_BARS.map((w) => (
            <div
              key={w}
              {...stylex.props(styles.sheetBar, styles.barWidth(w))}
            />
          ))}
        </div>
      </div>
      <div {...stylex.props(styles.chatBubble, styles.bubbleOut)}>
        <div {...stylex.props(styles.bubbleLines)}>
          {OUT_BARS.map((w) => (
            <div
              key={w}
              {...stylex.props(
                styles.sheetBar,
                styles.bubbleOutBar,
                styles.barWidth(w),
              )}
            />
          ))}
        </div>
        {icon}
      </div>
    </div>
  );
}

export function EmptyState({
  icon,
  title,
  action,
  placement = "block",
  art = "sheets",
  className,
  xstyle,
  style,
  children,
  ...props
}: Omit<React.ComponentPropsWithoutRef<"div">, "title"> & {
  /** 22px glyph from components/icons.tsx. Block and page placement only: in
   *  a row or card it would out-weigh the sentence beside it. */
  icon?: React.ReactNode;
  title?: React.ReactNode;
  /** Usually a <Button size="sm">: the one thing that fills the emptiness. */
  action?: React.ReactNode;
  /** `page` is for a state that IS the page (no reports, no databases): it
   *  sits higher and leads with a picture. Its parent should not centre it
   *  vertically, or the picture lands in the middle after all. `popup` is
   *  the same picture filling a popover's body, centred in it. */
  placement?: StatePlacement;
  /** The page picture: sheets of paper by default. `chart` draws a small
   *  dashboard and no glyph: the chart already says what the page is.
   *  `conversation` draws two message bubbles, for a page a conversation
   *  fills (Support). Page and popup placement only. */
  art?: EmptyArtKind;
  /** StyleX merged last in the primitive's own stylex.props call, so it wins
   *  by argument order. Never pass StyleX through `className`. */
  xstyle?: Styles;
}) {
  // A Library page's list has one empty state, the page's: an empty row in
  // a Settings panel shown as a page takes it.
  if (React.useContext(SettingsAsPage) && placement === "row")
    placement = "page";
  if (placement === "page" || placement === "popup")
    return (
      <div
        {...props}
        {...sx(
          [placements[placement], emptyArtMarker, xstyle],
          className,
          style,
        )}
      >
        {art === "chart" ? (
          <ChartArt />
        ) : art === "conversation" ? (
          <ChatArt icon={icon} />
        ) : (
          <EmptyArt icon={icon} />
        )}
        {title && <div {...stylex.props(styles.pageTitle)}>{title}</div>}
        {children && <div {...sx(styles.pageBody, SELECTABLE)}>{children}</div>}
        {action && <div {...stylex.props(styles.actionPage)}>{action}</div>}
      </div>
    );
  const block = placement === "block" || placement === "pane";
  return (
    <div {...props} {...sx([placements[placement], xstyle], className, style)}>
      {block && icon && <span {...stylex.props(styles.emptyIcon)}>{icon}</span>}
      {title && <div {...stylex.props(styles.emptyTitle)}>{title}</div>}
      {children && (
        <div {...sx([styles.emptyBody, block && styles.measure], SELECTABLE)}>
          {children}
        </div>
      )}
      {action && (
        <div
          {...stylex.props(block ? styles.actionBlock : styles.actionInline)}
        >
          {action}
        </div>
      )}
    </div>
  );
}

export function LoadingState({
  placement = "block",
  spinner = true,
  fit = false,
  className,
  xstyle,
  style,
  children,
  ...props
}: React.ComponentPropsWithoutRef<"div"> & {
  placement?: StatePlacement;
  spinner?: boolean;
  /** The state and its label keep to the host's column, so a long one
   *  wraps instead of widening it (a repository's name while it is being
   *  added). */
  fit?: boolean;
  /** StyleX merged last in the primitive's own stylex.props call, so it wins
   *  by argument order. Never pass StyleX through `className`. */
  xstyle?: Styles;
}) {
  // The mark follows the placement, because the placement is already the
  // answer to "how much is waiting". A `block` stands in for a whole region,
  // which is what the launch wave is for, and it sits ABOVE the label there —
  // the splash's own arrangement, and the one that reads as a page rather than
  // as a sentence with a mark in front of it. A `row` or a `card` is a small
  // thing working inside a page that has already arrived, so it keeps the ring
  // on the label's line, where bars would be illegible anyway.
  const block = placement === "block" || placement === "pane";
  return (
    <div
      role="status"
      aria-live="polite"
      {...props}
      {...sx(
        [placements[placement], fit && styles.loadingLabelFit, xstyle],
        className,
        style,
      )}
    >
      {block && spinner && (
        <PageLoader className={stylex.props(styles.dim).className} />
      )}
      <div
        {...sx(
          [styles.loadingLabel, fit && styles.loadingLabelFit],
          SELECTABLE,
        )}
      >
        {!block && spinner && <Spinner />}
        {children}
      </div>
    </div>
  );
}

/**
 * The frame every skeleton wears, so a ghost is one thing in this app rather
 * than a shape each surface re-derives: it announces itself to a reader, it
 * breathes, and it holds itself back a beat before it shows.
 *
 * The hold-back is the part worth stating. Most of what these stand in for
 * arrives fast enough that a placeholder would flash and go, which is more
 * distracting than the gap it filled, so only a wait long enough to notice
 * gets stood in for. It is spelled as a delayed CSS fade (`ghostIn`)
 * rather than a mounted-later component, which is what keeps the shape in
 * layout from the first paint: the height is reserved while the ghost is still
 * invisible, so real rows replace it in place instead of dropping the page
 * down as they land.
 *
 * Two elements, and they cannot be collapsed into one: the fade and the breath
 * both animate opacity, so the delay sits on the outside and the pulse on the
 * inside. `className` styles the inner box — the one that IS the ghost.
 */
export function Skeleton({
  label = "Loading",
  className,
  style,
  children,
  ...props
}: React.ComponentPropsWithoutRef<"div"> & { label?: string }) {
  return (
    <div
      role="status"
      aria-live="polite"
      aria-label={label}
      {...stylex.props(styles.ghostFrame)}
      {...props}
    >
      <div {...sx(styles.ghost, className, style)}>{children}</div>
    </div>
  );
}

/**
 * One bar of ghost ink — a line of text that hasn't arrived. The height is a
 * title's; `line="supporting"` is the shorter line under one, with the space
 * above it. Every skeleton draws with this so they share a weight and a
 * corner, and so a change to what a placeholder is made of is one edit.
 */
export function SkeletonBar({
  width,
  line = "title",
  className,
  xstyle,
  style,
  ...props
}: React.ComponentPropsWithoutRef<"div"> & {
  /** How much of the row the line it stands in for takes, e.g. `"62%"`. */
  width?: string;
  /** `figure` stands in for a stat tile's large number. */
  line?: "title" | "supporting" | "figure";
  /** Placement only, merged last in the primitive's own stylex.props call. */
  xstyle?: LayoutStyles;
}) {
  return (
    <div
      {...props}
      {...sx(
        [
          styles.bar,
          line === "supporting" && styles.barSupporting,
          line === "figure" && styles.barFigure,
          width !== undefined && styles.barWidth(width),
          xstyle,
        ],
        className,
        style,
      )}
    />
  );
}

/**
 * Ragged on purpose — a column of equal bars reads as a component, and a
 * component that never resolves reads as a bug. Uneven ones read as titles
 * about to arrive.
 */
const SKELETON_WIDTHS = [
  "62%",
  "41%",
  "73%",
  "52%",
  "35%",
  "66%",
  "47%",
  "58%",
];

/**
 * A list that hasn't arrived, standing in for the rows it will become.
 *
 * The alternative — showing the empty state until data lands — is what makes a
 * slow load read as data loss rather than as waiting: "Nothing archived yet"
 * is a confident, false statement about a list that is merely in flight.
 *
 * One slow breath across the whole block, not a travelling sheen: the rows are
 * the message, and a shimmer would drag the eye along them. Under
 * prefers-reduced-motion base.css stops it after a cycle, which is the right
 * amount of "gentler, not zero" for a placeholder.
 */
export function ListSkeleton({
  rows = 6,
  variant = "cards",
  lines = 1,
  placement,
  rowClassName,
  label = "Loading",
  className,
  style,
  ...props
}: React.ComponentPropsWithoutRef<"div"> & {
  rows?: number;
  /**
   * Which list this stands in for. `cards` is a column of separate panels;
   * `rows` is the divided list inside one `CardList`; `bare` is a quiet,
   * borderless navigation list. Standing in for the wrong one is its own kind
   * of lie — the placeholder should be the shape that replaces it.
   */
  variant?: "cards" | "rows" | "bare";
  /** Rows that carry a second line (a subject under a name) stand in with
   *  two bars. Cards always have two. */
  lines?: 1 | 2;
  /** `page`: the list sits in a page's column (Issues, Archived, Feed) and
   *  takes the page lists' outdent, so no caller re-derives it. `sidebar`:
   *  the list sits in a sidebar (Sessions, Channels) and takes the
   *  sidebar's row geometry. */
  placement?: "page" | "sidebar";
  /** Match the geometry of the row this stands in for. */
  rowClassName?: string;
  label?: string;
}) {
  const cards = variant === "cards";
  const divided = variant === "rows";
  const page = placement === "page";
  const sidebar = placement === "sidebar";
  return (
    <Skeleton
      label={label}
      {...props}
      {...sx(
        [
          styles.column,
          cards && styles.cardsGap,
          !cards && !divided && styles.bareGap,
          page && styles.pageList,
          sidebar && styles.sidebarList,
        ],
        className,
        style,
      )}
    >
      {Array.from({ length: rows }, (_, i) => (
        <div
          key={i}
          {...sx(
            [
              cards ? styles.ghostCard : styles.ghostRow,
              page && !cards && styles.pageRow,
              sidebar && !cards && styles.sidebarRow,
              divided && i > 0 && styles.ghostRowDivided,
            ],
            rowClassName,
          )}
        >
          <SkeletonBar width={SKELETON_WIDTHS[i % SKELETON_WIDTHS.length]} />
          {cards ? (
            <SkeletonBar width="26%" line="supporting" />
          ) : (
            lines === 2 && (
              <SkeletonBar
                width={SKELETON_WIDTHS[(i + 3) % SKELETON_WIDTHS.length]}
                line="supporting"
              />
            )
          )}
        </div>
      ))}
    </Skeleton>
  );
}

/**
 * A conversation that hasn't arrived, in the shape it will take: two turns of
 * ghost prose with a ghost bubble above each.
 *
 * The alternative is a spinner in the middle of the canvas, and in this app a
 * spinner says the wrong thing — the PixelSpinner is what a session wears while
 * an agent is WORKING, so wearing it to fetch a transcript reads as "the model
 * is generating" for a session that finished hours ago. Ghost rows can only
 * mean "the words are on their way".
 *
 * The geometry is the transcript's own: the reading column, `mb-4.5` between
 * turns, bubbles right-aligned and rounded-xs like `msgBubbleUser`. So the ghosts
 * sit where the real rows will, and nothing jumps when they land. What it does
 * NOT reuse is `msgRow` itself — that string carries the `.msg` hook
 * `useSessionScroll` queries to find turn boundaries, and a placeholder is not
 * a turn to scroll to.
 */
const TRANSCRIPT_GHOST_TURNS: {
  bubble: { height: string; width: string };
  lines: string[];
}[] = [
  { bubble: { height: "42px", width: "42%" }, lines: ["68%", "84%", "51%"] },
  { bubble: { height: "32px", width: "28%" }, lines: ["76%", "38%"] },
];

export function TranscriptSkeleton({
  className,
  style,
  label = "Loading conversation",
  ...props
}: React.ComponentPropsWithoutRef<"div"> & { label?: string }) {
  return (
    <Skeleton label={label} {...props} {...sx(styles.column, className, style)}>
      {TRANSCRIPT_GHOST_TURNS.map(({ bubble, lines }) => (
        <React.Fragment key={bubble.width}>
          <div {...stylex.props(styles.turn)}>
            <div
              {...stylex.props(
                styles.bar,
                styles.bubbleBar,
                styles.bubble(bubble.height, bubble.width),
              )}
            />
          </div>
          <div {...stylex.props(styles.turn, styles.turnLines)}>
            {lines.map((width) => (
              <SkeletonBar key={width} width={width} />
            ))}
          </div>
        </React.Fragment>
      ))}
    </Skeleton>
  );
}

type AlertVariant = "error" | "warn" | "info";

// Border at 40% of the hue over its soft fill — the `.form-error` recipe,
// generalised, with the same `ink` mix `Badge`'s outline set uses.
const alertVariants = {
  error: styles.error,
  warn: styles.warn,
  info: styles.info,
} satisfies Record<AlertVariant, StyleXStyles>;

// The plain appearance drops the box for one quiet line led by a tinted glyph,
// for a note under a control (a composer) where a filled box would outweigh
// the control itself.
const alertGlyphs: Record<
  AlertVariant,
  (p: React.ComponentProps<typeof IconInfoCircle>) => React.ReactElement
> = {
  error: IconWarningTriangle,
  warn: IconWarningTriangle,
  info: IconInfoCircle,
};

const alertTextColors = {
  error: styles.errorInk,
  warn: styles.warnInk,
  info: styles.infoInk,
} satisfies Record<AlertVariant, StyleXStyles>;

export function InlineAlert({
  variant = "error",
  appearance = "box",
  title,
  onDismiss,
  onRetry,
  retryLabel = "Try again",
  className,
  xstyle,
  style,
  children,
  onClick,
  ...props
}: Omit<React.ComponentPropsWithoutRef<"div">, "title"> & {
  variant?: AlertVariant;
  appearance?: "box" | "plain";
  title?: React.ReactNode;
  /** Renders a × and, preserving how these boxes have always behaved, makes
   *  the whole box dismiss on click — the × is what makes that discoverable
   *  and reachable from the keyboard. */
  onDismiss?: () => void;
  onRetry?: () => void;
  retryLabel?: string;
  /** StyleX merged last in the primitive's own stylex.props call, so it wins
   *  by argument order. Never pass StyleX through `className`. */
  xstyle?: Styles;
}) {
  if (appearance === "plain") {
    const Glyph = alertGlyphs[variant];
    return (
      <div
        role="alert"
        onClick={onClick}
        {...props}
        {...sx([styles.plain, xstyle], cn(SELECTABLE, className), style)}
      >
        <Glyph
          aria-hidden
          className={
            stylex.props(styles.noShrink, alertTextColors[variant]).className
          }
        />
        <div {...stylex.props(styles.shrinkable)}>
          {title && <span {...stylex.props(styles.plainTitle)}>{title} </span>}
          {children}
        </div>
        {onRetry && (
          <button
            type="button"
            {...stylex.props(styles.plainRetry, focusStyles.ring)}
            onClick={onRetry}
          >
            {retryLabel}
          </button>
        )}
        {onDismiss && (
          <button
            type="button"
            aria-label="Dismiss"
            {...stylex.props(
              styles.dismiss,
              styles.plainDismiss,
              focusStyles.ring,
            )}
            onClick={onDismiss}
          >
            <IconX size={20} />
          </button>
        )}
      </div>
    );
  }
  return (
    <div
      role="alert"
      onClick={(e) => {
        onClick?.(e);
        onDismiss?.();
      }}
      {...props}
      {...sx(
        [
          styles.box,
          alertVariants[variant],
          onDismiss && styles.pressable,
          xstyle,
        ],
        className,
        style,
      )}
    >
      <div {...stylex.props(styles.boxBody)}>
        {title && <div {...stylex.props(styles.boxTitle)}>{title}</div>}
        <div
          {...stylex.props(
            styles.shrinkable,
            Boolean(title) && styles.boxTitled,
          )}
        >
          {children}
        </div>
      </div>
      {onRetry && (
        <button
          type="button"
          {...stylex.props(styles.boxRetry, styles.fades, focusStyles.ring)}
          onClick={(e) => {
            e.stopPropagation();
            onRetry();
          }}
        >
          {retryLabel}
        </button>
      )}
      {onDismiss && (
        <button
          type="button"
          aria-label="Dismiss"
          {...stylex.props(
            styles.dismiss,
            styles.boxDismiss,
            styles.fades,
            styles.fadesMore,
            focusStyles.ring,
          )}
          onClick={(e) => {
            e.stopPropagation();
            onDismiss();
          }}
        >
          <IconX size={20} />
        </button>
      )}
    </div>
  );
}
