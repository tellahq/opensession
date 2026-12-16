import * as stylex from "@stylexjs/stylex";
import {
  blur,
  color,
  controlHeight,
  corner,
  layer,
  leading,
  media,
  motion,
  radius,
  shadow,
  space,
  stroke,
  text,
  tint,
  weight,
} from "../ui/tokens.stylex";
import {
  summaryCard,
  wsBandMarker,
  wsCardMarker,
  wsFrameMarker,
  wsGroupMarker,
  wsRowMarker,
} from "./workspace.stylex";
import { focusStyles } from "../ui/focus-styles";
import { classString } from "../ui/sx";

/**
 * The workspace summary: the session header's floating stand-in for the right
 * Workspace panel, and the smaller version of it.
 *
 * It is a list of quiet rows, not a dashboard. One glyph, one label, and a
 * value or an action parked at the right edge. Nothing inside it carries a
 * fill of its own: no plates, no cards, no boxed sections. On first sight it
 * is text on one surface, and the only paint that ever appears is the hover
 * pill under the pointer. That is what lets the labels do the work, and it is
 * why the one row that has something to report (a failing check, a diff's
 * +/−) is the only thing in the card with colour.
 *
 * Rows are full-width buttons rather than text with a link inside: the whole
 * row is the target, which is what makes a 300px card usable without aiming.
 *
 * The grammar is the left sidebar's, deliberately. A shared leading rail, a
 * band label over its own rows, and the same `radius.control` pill under the
 * pointer. This is the sidebar's shape at the other edge of the window, so it
 * should not need learning twice.
 *
 * `wsSummary` holds the styles; the `WS_SUMMARY_*` strings are the same
 * styles as class names, for the PR strip, the review and the threads panel,
 * which still compose them as strings.
 */

/*
 * Ancestor conditions, written inline because StyleX compiles
 * `stylex.when.ancestor` only inside `stylex.create`:
 *   `[data-embedded]` on `wsCardMarker`  the phone's embedded card
 *   `[data-flush]` on `wsGroupMarker`    the desktop card's plain PR group
 *   `:is(*)` on `wsBandMarker`           inside the PR band (a plain
 *                                        "is a descendant of" test)
 *   `:hover` on `wsRowMarker` / `wsFrameMarker`  a row's or frame's hover
 */

/** The rows' width inside the card's 8px gutters. */
const ROW_WIDTH = `calc(100% - ${space.s16})`;

export const wsSummary = stylex.create({
  /**
   * The summary's complete surface treatment. Review's changed-file tree
   * reuses it so the two adjacent containers have the same glass, soft ring,
   * and corner.
   */
  surface: {
    "--popup-glass": summaryCard.glass,
    "--popup-blur": summaryCard.glassBlur,
    "--smooth-ring-color": summaryCard.ring,
    borderRadius: radius.card,
    ["cornerShape"]: corner.squircle,
    backgroundColor: color.popupGlass,
    backdropFilter: "var(--popup-blur)",
    boxShadow: shadow.ringSm,
  },

  /**
   * The popup body. Fixed width, so the rows truncate rather than reflow and
   * a long branch name cannot make the card wider than the header it hangs
   * from.
   *
   * It grows to the room the column leaves under the header (the
   * positioner's `--available-height`, already inside the 12px collision
   * padding) and only then scrolls. A fixed 640px cap hid the Browser tile
   * and the last assets behind a scroll with no visible scrollbar while half
   * the column stood empty below the card.
   *
   * This is broader and taller than the compact menus that use
   * `radius.card`, so its corner takes one small step up. The inner PR band
   * inherits that step below, keeping the two surfaces visually concentric.
   *
   * Its 8px top and bottom padding keeps the first plate close to the card
   * edge without pressing against it.
   */
  card: {
    display: "flex",
    flexDirection: "column",
    width: summaryCard.width,
    maxWidth: summaryCard.maxWidth,
    maxHeight: summaryCard.maxHeight,
    overflowY: "auto",
    paddingBlock: space.s8,
  },

  /** The card's glass, over the popover's own surface (which brings the
   *  soft ring and the shadow): the popup surface thinned and blurred. */
  cardGlass: {
    "--popup-glass": summaryCard.glass,
    "--popup-blur": summaryCard.glassBlur,
  },

  /**
   * Band label ("Assets"), taken from the sidebar so the card heads its
   * lists the way the sidebar heads its own. It shares the rows' 16px
   * content rail, but not their 32px pitch: a label belongs to the rows
   * under it, so it keeps the gap above and gives up most of the one below.
   *
   * It opens its band with the gap a hairline used to hold. A label set
   * apart by space already reads as the start of something, so the line
   * under it was drawing a boundary the layout had drawn first, and the card
   * says elsewhere that nothing in it carries a rule.
   *
   * Quiet ink, medium weight. The label names a band, it does not compete
   * with the rows in it: a bold, darker heading over four grey rows made the
   * heading the loudest thing in a card whose subject is the rows.
   *
   * The band above it has no label. It holds the state of the work itself,
   * which is what the card IS, and a heading over it could only repeat the
   * card's own name back at you.
   */
  section: {
    marginTop: { default: space.s12, ":first-child": space.s4 },
    display: "flex",
    height: space.s24,
    flexShrink: 0,
    alignItems: "center",
    paddingInline: space.s16,
    fontSize: text.label,
    fontWeight: weight.medium,
    color: color.dim,
  },

  /**
   * A row. 32px tall on a 300px card, the medium control height, which is
   * the proportion a dense list needs before it stops reading as a cramped
   * menu. Anything under about 28 and the glyph column and the labels start
   * to crowd.
   *
   * The glyph sits 6px from its label. A row is one thing being named, so
   * the mark and the words it belongs to should read as a pair rather than
   * as two columns.
   *
   * Inside the PR band the row is already inset by the band, and the neutral
   * hover plate would sit as a grey patch on a tinted surface. It gives up
   * the gutter and washes with the row's own ink instead, so the hover reads
   * as the band getting darker rather than as a second colour landing on it.
   *
   * Spread `wsRowMarker` with it: a trailing action reads the row's hover.
   */
  row: {
    marginInline: {
      default: space.s8,
      [stylex.when.ancestor(":is(*)", wsBandMarker)]: space.s0,
    },
    display: "flex",
    height: controlHeight.md,
    minHeight: {
      default: null,
      [stylex.when.ancestor(":is([data-embedded])", wsCardMarker)]:
        controlHeight.touch,
    },
    width: {
      default: ROW_WIDTH,
      [stylex.when.ancestor(":is(*)", wsBandMarker)]: "100%",
    },
    minWidth: 0,
    flexShrink: 0,
    cursor: "pointer",
    alignItems: "center",
    gap: space.s6,
    borderRadius: radius.control,
    ["cornerShape"]: corner.squircle,
    borderStyle: "none",
    backgroundColor: {
      default: color.transparent,
      ":hover": { default: null, [media.hover]: color.hover },
      [stylex.when.ancestor(":is(*)", wsBandMarker)]: {
        default: color.transparent,
        ":hover": { default: null, [media.hover]: summaryCard.bandHover },
      },
    },
    paddingInline: space.s8,
    textAlign: "left",
    fontSize: text.itemTitle,
    color: color.fg,
  },

  /**
   * A row with its own action beside it (Commit, Re-review): the row and a
   * small Button share the row's height, and the row gives up its gutter to
   * the pair. The row is a `ListRow` carrying `row` plus `splitMain`.
   */
  splitRow: {
    marginInline: space.s8,
    display: "flex",
    height: { default: controlHeight.md, [media.phone]: controlHeight.touch },
    width: ROW_WIDTH,
    minWidth: 0,
    flexShrink: 0,
    alignItems: "center",
    gap: space.s4,
  },
  splitMain: {
    marginInline: space.s0,
    height: "100%",
    width: "auto",
    minWidth: 0,
    flex: "1",
  },

  /**
   * The one row that holds a real control: the PR headline and its action
   * (Merge, Push, Pull, Resolve). Taller than a plain row because a button
   * has its own height, and unhoverable because it is not one target: the
   * label goes to the PR, the button does the thing.
   */
  statusRow: {
    marginInline: {
      default: space.s8,
      [stylex.when.ancestor(":is(*)", wsBandMarker)]: space.s0,
    },
    display: "flex",
    minHeight: controlHeight.lg,
    width: {
      default: ROW_WIDTH,
      [stylex.when.ancestor(":is(*)", wsBandMarker)]: "100%",
    },
    minWidth: 0,
    flexShrink: 0,
    alignItems: "center",
    gap: space.s6,
    borderRadius: radius.control,
    ["cornerShape"]: corner.squircle,
    paddingRight: space.s8,
    paddingLeft: space.s10,
    textAlign: "left",
    fontSize: text.itemTitle,
    color: color.fg,
  },

  /**
   * The PR band: the card's one plate, at the top, holding everything about
   * the pull request. Where it stands with its action, and the preview
   * environment that PR deployed.
   *
   * It is the single exception to "nothing in this card carries a fill",
   * and it earns it the same way the one coloured row does: the state of the
   * work is what the card is for, so it is the thing that should be visible
   * before the card is read. The fill is the strip's own tone band
   * (`PR_SUMMARY_BAND_BG`), which is what makes the card and the panel's
   * strip the same object seen twice rather than two designs for one fact.
   * A muted state gets no fill at all: a PR with nothing to report has no
   * colour to lend, and a grey plate would only draw a box around two rows.
   *
   * Its 8px outer gutter keeps its rows on the card's 16px content rail. Its
   * radius stays near the popup's own: subtracting the full gutter left a
   * plate this short reading as a rectangle, so it gives up 2px instead of 8.
   */
  band: {
    marginInline: {
      default: space.s8,
      [stylex.when.ancestor(":is([data-embedded])", wsCardMarker)]: space.s0,
    },
    marginBottom: {
      default: space.s4,
      [stylex.when.ancestor(":is([data-embedded])", wsCardMarker)]: space.s0,
      // The last thing in the group: the next group keeps its own gap.
      [stylex.when.ancestor(":is([data-flush])", wsGroupMarker)]: {
        default: space.s4,
        ":last-child": space.s0,
      },
    },
    display: "flex",
    minWidth: 0,
    flexShrink: 0,
    flexDirection: "column",
    // On the phone the band is the card's first plate, edge to edge.
    paddingInline: {
      default: null,
      [stylex.when.ancestor(":is([data-embedded])", wsCardMarker)]: space.s8,
    },
    paddingBlock: {
      default: null,
      [stylex.when.ancestor(":is([data-embedded])", wsCardMarker)]: space.s12,
    },
    borderRadius: {
      default: summaryCard.bandRadius,
      [stylex.when.ancestor(":is([data-embedded])", wsCardMarker)]: "inherit",
    },
    ["cornerShape"]: corner.squircle,
  },
  /** The band's inner padding, once it has a fill to hold. An untinted band
   *  is invisible, so it stays flush and the rows keep the list's own pitch.
   *  8px above and below, the same as the row's right padding, so the action
   *  pill sits evenly inset rather than pressed against the band's edges. */
  bandPad: { paddingBlock: space.s8 },

  /**
   * The leading column every row opens with, whatever it holds: a glyph, an
   * asset's thumbnail, or nothing at all. It is the sidebar's rail at this
   * card's scale, and for the same reason: sized once here, so the marks
   * share a centre line AND the labels after them share a left edge.
   *
   * 20px because that is what the icon set actually draws: `Svg` in
   * components/icons.tsx clamps `size` up to a 20px minimum.
   */
  rail: {
    display: "grid",
    width: controlHeight.xs,
    height: controlHeight.xs,
    flexShrink: 0,
    placeItems: "center",
  },

  /** A glyph in that rail. Faint: the label is the content, the icon only
   *  says which kind of thing the row is. */
  icon: { color: color.faint },

  /** The label. It truncates, because a PR title or a worktree path is
   *  routinely longer than the card. */
  label: {
    minWidth: 0,
    flex: "1",
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
  },

  /** Right-edge action word ("Fix", "Pull", "Commit"). Reads as text until
   *  the row is hovered, then takes the accent, because the row itself is
   *  the button. */
  action: {
    flexShrink: 0,
    fontSize: text.meta,
    fontWeight: weight.medium,
    color: {
      default: color.dim,
      [stylex.when.ancestor(":hover", wsRowMarker)]: {
        default: null,
        [media.hover]: color.accentInk,
      },
    },
  },

  /** A count parked at a place row's right edge (live portals, working
   *  agents). Tone comes from the caller; a number that only reports takes
   *  `color.faint`, one that means something is running `color.yellow`,
   *  exactly as the panel's own tab strip reads them. */
  count: {
    flexShrink: 0,
    fontSize: text.meta,
    fontWeight: weight.regular,
    fontVariantNumeric: "tabular-nums",
  },

  /** The PR row's trailing state word ("Draft", "Merged", "Changes
   *  requested"). Tone comes from the caller; this is only the shape. */
  state: {
    flexShrink: 0,
    fontSize: text.meta,
    fontWeight: weight.medium,
  },

  /**
   * The screenshot strip.
   *
   * Pictures are the one thing in this card a row cannot say, so they are
   * shown at the width the card has, and scroll sideways rather than growing
   * the list past the window. No plate under them: each frame's own border
   * holds the row together. It keeps the rows' 16px content rail.
   *
   * The 8px top padding is what makes its label sit like every other one: a
   * row band gets the gap under its heading for free, a frame has no slack.
   * `flexShrink: 0` because the card is a capped-height flex column and the
   * strip would otherwise be squashed to a hairline instead of scrolling.
   */
  strip: {
    marginInline: space.s8,
    display: "flex",
    flexShrink: 0,
    scrollSnapType: "x mandatory",
    scrollPaddingLeft: space.s8,
    scrollbarWidth: "none",
    gap: space.s8,
    overflowX: "auto",
    overflowY: "hidden",
    paddingInline: space.s8,
    paddingTop: space.s8,
    // Last in the card, it adds 8px to the card's own 8px, so a tile's edge
    // stands as far from the bottom as from the sides.
    paddingBottom: {
      default: space.s4,
      [stylex.when.ancestor(":last-child", wsGroupMarker)]: space.s8,
    },
    "::-webkit-scrollbar": { display: "none" },
  },

  /**
   * The strip, expanded: the same frames wrapping into rows that fill the
   * column, so a session with many assets shows them at once instead of two
   * at a time. Side panel and phone only (`assetsGridAllowed`). It keeps the strip's rail and padding, so switching between
   * the two only changes where the frames go.
   */
  grid: {
    marginInline: space.s8,
    display: "grid",
    flexShrink: 0,
    gridTemplateColumns: summaryCard.gridColumns,
    // A capped window onto the assets that scrolls on its own, so a session
    // with a hundred captures does not push everything under it off screen.
    maxHeight: summaryCard.gridMaxHeight,
    overflowY: "auto",
    overscrollBehavior: "contain",
    scrollbarWidth: "thin",
    gap: space.s8,
    paddingInline: space.s8,
    paddingTop: space.s8,
    paddingBottom: {
      default: space.s4,
      [stylex.when.ancestor(":last-child", wsGroupMarker)]: space.s8,
    },
  },
  /** A frame in the grid: its cell's width, whatever the column holds. */
  gridFrame: { minWidth: 0 },

  /** One frame in that strip. The element is a `MediaButton`, which owns
   *  the bare button, its focus ring and its zeroed line; the frame's layout
   *  is `frameBody`, a box inside it, which gives text back its line. Spread
   *  `wsFrameMarker` with it. */
  frame: {
    flexShrink: 0,
    scrollSnapAlign: "start",
  },
  frameBody: {
    display: "flex",
    flexDirection: "column",
    gap: space.s4,
    lineHeight: leading.body,
  },
  /** Two frames side by side, and a sliver of the next: what says the strip
   *  scrolls. */
  framePair: { width: summaryCard.pairFrame },

  /** The picture itself. It carries a hairline because a capture's own edge
   *  is whatever it happened to end on. `color.line`, not the strong step:
   *  the frame only has to hold the picture's shape. Contained, because a
   *  screenshot is only worth showing whole. A control's corner, not a
   *  row's: a picture this size with a 7px corner read as square in the
   *  card's round glass. */
  frameMedia: {
    position: "relative",
    display: "block",
    aspectRatio: "16 / 9",
    width: "100%",
    overflow: "hidden",
    borderRadius: radius.control,
    ["cornerShape"]: corner.squircle,
    borderStyle: "solid",
    borderWidth: stroke.hairline,
    borderColor: color.line,
    backgroundColor: {
      default: color.page,
      [stylex.when.ancestor(":hover", wsFrameMarker)]: {
        default: null,
        [media.hover]: color.hover,
      },
    },
    transitionProperty:
      "color, background-color, border-color, outline-color, text-decoration-color, fill, stroke",
    transitionTimingFunction: motion.ease,
    transitionDuration: motion.micro,
  },

  /** The tile's hairline, drawn again on top of a live page. The page is
   *  laid over the whole tile, border included, so without it a white page
   *  has no edge against the card. */
  frameEdge: {
    pointerEvents: "none",
    position: "absolute",
    inset: space.s0,
    zIndex: layer.overPreview,
    borderRadius: radius.control,
    ["cornerShape"]: corner.squircle,
    borderStyle: "solid",
    borderWidth: stroke.hairline,
    borderColor: color.line,
  },

  /** The filename under a frame: the picture is the content, but the name
   *  is how you refer to it ("use the dark one"). */

  /** The address of a live page, laid over its bottom-left corner like a
   *  video's title: dark glass, so it reads on any page. */
  frameHost: {
    pointerEvents: "none",
    position: "absolute",
    bottom: space.s8,
    left: space.s8,
    zIndex: layer.overPreview,
    maxWidth: ROW_WIDTH,
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
    borderRadius: radius.pill,
    ["cornerShape"]: "round",
    backgroundColor: tint.black55,
    paddingInline: space.s10,
    paddingBlock: space.s4,
    fontSize: text.meta,
    fontWeight: weight.medium,
    color: color.onScrim,
    WebkitBackdropFilter: blur.xl,
    backdropFilter: blur.xl,
  },

  /** A newer preview deploy is on its way, laid over the live page's
   *  top-right corner in the host pill's dark glass. */
  frameDeploying: {
    pointerEvents: "none",
    position: "absolute",
    top: space.s8,
    right: space.s8,
    zIndex: layer.overPreview,
    display: "inline-flex",
    alignItems: "center",
    gap: space.s6,
    borderRadius: radius.pill,
    ["cornerShape"]: "round",
    backgroundColor: tint.black55,
    paddingBlock: space.s4,
    paddingRight: space.s10,
    paddingLeft: space.s8,
    fontSize: text.meta,
    fontWeight: weight.medium,
    color: color.onScrim,
    WebkitBackdropFilter: blur.xl,
    backdropFilter: blur.xl,
  },

  /** The badge's spinner (the small one), in the pill's white ink: the
   *  globe's amber is too dark to read on the glass. */
  frameSpinner: { color: color.onScrim },

  /** A picture in the list, centred in the rail the glyphs use: a 16px tile
   *  in a 20px slot, the inset the sidebar gives its repo tiles. */
  thumb: {
    width: space.s16,
    height: space.s16,
    overflow: "hidden",
    borderRadius: radius.sm,
    ["cornerShape"]: corner.squircle,
    borderStyle: "solid",
    borderWidth: stroke.hairline,
    borderColor: color.line,
    backgroundColor: color.panel,
    objectFit: "cover",
  },
});

/** A PR's state word in its own tone (the StyleX form of `PR_STATE_TEXT`):
 *  the same reading the PR strip and the sidebar give it. */
export const prStateText = stylex.create({
  green: { color: color.green },
  purple: { color: color.purple },
  red: { color: color.red },
  yellow: { color: color.yellow },
  muted: { color: color.dim },
});

/** A line's tone (`ReviewLine.tone`, the review's score) as its ink. */
export const toneText = stylex.create({
  fg: { color: color.fg },
  dim: { color: color.dim },
  faint: { color: color.faint },
  accent: { color: color.accentInk },
  blue: { color: color.blue },
  green: { color: color.green },
  purple: { color: color.purple },
  red: { color: color.red },
  yellow: { color: color.yellow },
});
export type TextTone = keyof typeof toneText;

/** Wide Review keeps its scroller full width so the native scrollbar stays at
 * the window edge, beyond the summary card. These child clearances reserve the
 * summary column (the card's width plus its 12px gutter) with an 8px visible
 * gap. They stay 8px apart because the file canvas supplies its own 8px inner
 * gutter, keeping its border aligned with the toolbar. */
const clearance = stylex.create({
  bar: {
    marginRight: {
      default: null,
      [media.desktop]: summaryCard.reviewBarClearance,
    },
  },
  canvas: {
    marginRight: {
      default: null,
      [media.desktop]: summaryCard.reviewCanvasClearance,
    },
  },
});

/** The PR band's selector hook: comments (InlineComments) and the phone card
 *  (WorkspaceSummary) find it by this name. */
export const WS_SUMMARY_BAND_HOOK = "ws-summary-band";

// Class-name forms of the styles above, for the surfaces outside this area
// that still compose class strings (the PR strip and review, the threads
// panel). Every style one element wears is in one call.
export const WS_SUMMARY_SURFACE = classString(wsSummary.surface);
export const WS_SUMMARY_REVIEW_BAR_CLEARANCE = classString(clearance.bar);
export const WS_SUMMARY_REVIEW_CANVAS_CLEARANCE = classString(clearance.canvas);
export const WS_SUMMARY_ROW = classString(
  wsSummary.row,
  focusStyles.ring,
  wsRowMarker,
);
export const WS_SUMMARY_STATUS_ROW = classString(wsSummary.statusRow);
export const WS_SUMMARY_BAND = `${WS_SUMMARY_BAND_HOOK} ${classString(
  wsSummary.band,
  wsBandMarker,
)}`;
export const WS_SUMMARY_BAND_PAD = classString(wsSummary.bandPad);
export const WS_SUMMARY_RAIL = classString(wsSummary.rail);
export const WS_SUMMARY_ICON = classString(wsSummary.icon);
export const WS_SUMMARY_LABEL = classString(wsSummary.label);
export const WS_SUMMARY_STATE = classString(wsSummary.state);
