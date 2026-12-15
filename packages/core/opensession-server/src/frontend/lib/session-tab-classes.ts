import * as stylex from "@stylexjs/stylex";
import type { DotTone } from "../ui/status";
import { appHeaderStyles as header } from "../ui/app-header-styles";
import { appBodyMarker } from "../ui/markers.stylex";
import { classString as sx } from "../ui/sx";
import {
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
  sessionTabMarker,
  shellMedia,
  tabScale,
  tabStripMarker,
} from "./shell.stylex";

/**
 * The session tab strip's vocabulary, in StyleX. This used to be the
 * `session-tab*` family in the old global stylesheet, and then utility strings.
 *
 * Two things shape everything here.
 *
 * 1. Desktop keeps quiet labels separated by short rules. On the phone PWA,
 *    every tab uses the same glass capsule as the top bar, while the active tab
 *    keeps a stronger filled surface.
 *
 * 2. Each tab state carries its whole colour set. A colored tab does not layer
 *    a fill over the plain tab's fill; `tabClass` returns exactly one background
 *    per state, from one `stylex.props` call.
 *
 * A few hooks survive on the markup with no styling of their own, because
 * things OUTSIDE this file name them:
 *
 *   · `data-session-tabs`, which the docked strip sets on `.app` and
 *     `.detail-pane` (useAncestorFlag): the top bar's scroll divider stands
 *     down while the strip overlaps that edge (DETAIL_TOPBAR), and the phone
 *     header's scroll edge stops at the strip (app-header-classes);
 *   · `session-tab-view` / `session-tab-reorder`: the phone strip hides itself
 *     with neither a view tab nor two session tabs (`strip` below), and
 *     DETAIL_PANE sets `--strip-clearance` off the same pair.
 */

/** Finds a tab strip, whichever way it is drawn. SessionTabs puts
 *  `data-tab-strip` on every strip's root, and the drag hit tests (split a
 *  pane, drop on the side panel) measure from it. */
export const TAB_STRIP_SELECTOR = "[data-tab-strip]";

/** What a precise pointer sees, and nothing else does. */
const fine = <T>(value: T) => ({
  default: null,
  [shellMedia.finePointer]: value,
});
const phone = <T>(value: T) => ({ default: null, [media.phone]: value });
const desktop = <T>(value: T) => ({ default: null, [media.desktop]: value });
const hover = <T>(rest: T, value: T) => ({
  default: rest,
  ":hover": { default: null, [media.hover]: value },
});

/** The strip hides on a phone with no view tab and one session tab: a lone
 *  session has nothing to switch between, so the strip is pure chrome. */
const LONE_STRIP =
  ":not(:has(.session-tab-view)):not(:has(.session-tab-reorder ~ .session-tab-reorder))";
const SELECTED_CHILD = ":has(> [aria-selected=true])";

/** The strip's edge fades, driven by its own scroll timeline. The two widths
 *  are registered with @property (base-theme.css) so they interpolate. */
// StyleX compiles a custom property in keyframes; its types only list the
// standard ones.
const fadeStart = stylex.keyframes({
  // @ts-expect-error -- a registered custom property, see above
  from: { "--tabs-fade-start": "0px" },
  // @ts-expect-error -- a registered custom property, see above
  to: { "--tabs-fade-start": "24px" },
});
const fadeEnd = stylex.keyframes({
  // @ts-expect-error -- a registered custom property, see above
  from: { "--tabs-fade-end": "24px" },
  // @ts-expect-error -- a registered custom property, see above
  to: { "--tabs-fade-end": "0px" },
});
/** A drop slot fades in where the dragged tab would land. */
const dropSlotIn = stylex.keyframes({
  from: { opacity: 0 },
  to: { opacity: 1 },
});

export const tabStyles = stylex.create({
  calmStrip: {
    paddingTop: 0,
    paddingLeft: space.s6,
    alignItems: "center",
  },
  calmBand: { backgroundColor: color.page },
  calmTab: {
    maxWidth: { default: tabScale.widthSolo, [media.phone]: tabScale.maxWidth },
    height: { default: controlHeight.md, [media.phone]: controlHeight.touch },
    paddingBlock: 0,
    paddingInlineStart: space.s12,
    fontWeight: weight.regular,
    borderRadius: radius.control,
    ["cornerShape"]: corner.squircle,
    borderWidth: 0,
    boxShadow: "none",
  },
  calmActive: { backgroundColor: color.hover },
  calmIdle: { backgroundColor: hover(color.transparent, color.hover) },
  /* ── The strip ──────────────────────────────────────────────────────── */

  /**
   * The bar itself. Desktop: a compact 40px band with one closing hairline,
   * drawn by a pseudo-element so it costs no height; the active tab's own
   * surface supplies the selection boundary. Phone: pulled out of flow and
   * pinned flush under the header's bottom edge, so it reads as fixed chrome,
   * borderless, with taps falling through between its glass controls.
   */
  strip: {
    position: { default: "relative", [media.phone]: "absolute" },
    display: {
      default: "flex",
      [media.phone]: { default: "flex", [LONE_STRIP]: "none" },
    },
    minWidth: 0,
    flexShrink: 0,
    alignItems: "center",
    gap: space.s2,
    paddingInline: space.s8,
    paddingBlock: {
      default: null,
      [media.desktop]: 0,
      [media.phone]: space.s2,
    },
    height: desktop(controlHeight.xl),
    backgroundColor: {
      default: null,
      [media.desktop]: color.page,
      [media.phone]: color.transparent,
    },
    pointerEvents: phone("none"),
    insetInline: phone(0),
    top: phone("var(--pane-header-h)"),
    zIndex: phone(6),
    // When overflowing tabs pass under the pinned +, pointing at the control
    // softens enough of the edge to reach the adjacent label (`scroll`).
    "--tabs-control-fade-end": desktop({
      default: null,
      ":has([data-tab-new]:hover)": tabScale.controlFadeEnd,
    }),
    "::after": {
      content: desktop('""'),
      pointerEvents: "none",
      position: "absolute",
      insetInline: 0,
      bottom: 0,
      height: stroke.hairline,
      backgroundColor: color.divider,
    },
  },
  /** The non-split bar climbs into the session header's slack: the header is
   *  a fixed 48px row whose title is centred, the tab labels are centred in
   *  this 40px band, and neither row can be trimmed on its own because the
   *  header's height lines it up with the sidebar's brand row. Split bars
   *  start at the top of an overflow-clipped column, so they keep their box. */
  stripClimb: { marginTop: desktop(tabScale.climb) },

  /**
   * The scrolling half of the strip. Its edge fades are driven by a CSS scroll
   * timeline (no scroll listeners, no re-renders), gated on the
   * `data-overflow` attribute the component writes, because a timeline that
   * goes inactive holds its last value instead of reverting.
   *
   * `1 1 auto`, not `1`: a zero basis sizes the scroll from nothing rather
   * than from its tabs. Desktop hugs the content so the pinned + sits right
   * after the last tab.
   */
  scroll: {
    display: "flex",
    minWidth: 0,
    flex: { default: "1 1 auto", [media.desktop]: "0 1 auto" },
    alignItems: "center",
    gap: space.s2,
    overflowX: "auto",
    overscrollBehaviorX: "contain",
    scrollbarWidth: "none",
    // The strip hands taps back to its scroll on a phone (`strip`).
    pointerEvents: phone("auto"),
    animationName: {
      default: null,
      "@supports (animation-timeline: scroll())": `${fadeStart}, ${fadeEnd}`,
    },
    animationDuration: {
      default: null,
      "@supports (animation-timeline: scroll())": "1ms",
    },
    animationFillMode: {
      default: null,
      "@supports (animation-timeline: scroll())": "both",
    },
    animationTimeline: {
      default: null,
      "@supports (animation-timeline: scroll())":
        "scroll(self inline), scroll(self inline)",
    },
    animationRange: {
      default: null,
      "@supports (animation-timeline: scroll())": tabScale.fadeRange,
    },
    maskImage: {
      default: null,
      "@supports (animation-timeline: scroll())": {
        default: null,
        ":is([data-overflow])": tabScale.fadeMask,
      },
    },
    "::-webkit-scrollbar": { display: "none" },
  },
  /** Only a split's strip is a size container: inline-size containment on
   *  the intrinsic-width desktop strip would erase the tabs from its flex
   *  basis and collapse the scroller. A split fills its width instead, so a
   *  tab can cap itself at the column (`100cqw`). */
  scrollSplit: { containerType: "inline-size", flex: "1 1 auto" },
  /**
   * The new layout's scroll: full height so a tab can reach the row's bottom
   * edge, and above the panel's outline (WORKSPACE_SHELL) so the active tab
   * covers it. The scroll masks itself when it overflows, which makes it a
   * stacking context, so the lift has to be here and not on the tab. The room
   * at the end, as wide as the tab's corner, holds the last tab's flare.
   */
  scrollAttached: {
    position: "relative",
    zIndex: layer.tabStrip,
    alignItems: "stretch",
    paddingRight: tabScale.radius,
  },
  /** The first tab stands on the panel's left edge, with no room for a flare
   *  before it. With the sidebar collapsed the strip starts further in, past
   *  the re-open control, and the first tab gets its flare and room back. A
   *  split's right strip never does: it always stands on the divider. */
  scrollAttachedLead: {
    paddingLeft: {
      default: null,
      [stylex.when.ancestor(":is([data-sidebar-collapsed])", appBodyMarker)]:
        tabScale.radius,
    },
  },

  /**
   * The new layout's strip. It sits in the grey window row rather than in a
   * band of its own, so it paints no fill and no closing rule. Tabs start
   * `--tab-top` under the window's top edge and their labels sit on the row's
   * middle; the active tab carries on to the row's bottom edge, where it meets
   * the sheet. It sets no `data-session-tabs`: that flag says a strip
   * overlaps the top bar's lower edge, and this one is beside the bar.
   */
  stripAttached: {
    position: "relative",
    display: "flex",
    minWidth: 0,
    flex: 1,
    alignItems: "stretch",
    gap: space.s2,
    "--tab-top": tabScale.top,
    paddingTop: "var(--tab-top)",
  },
  /** The + and history after attached tabs: lifted off the row's bottom by
   *  the same inset, so they centre on the row's middle with the labels. */
  controlAttached: { marginBottom: tabScale.lift },
  /** The + and focus controls: over the tabs sliding beside them. */
  control: { position: "relative", zIndex: 1 },
  controlPlace: { alignSelf: "center" },
  controlFixed: { flexShrink: 0 },

  /**
   * The drag-to-reorder group wraps every tab, sessions and view panes alike.
   * `flex: none` is load-bearing: the tabs inside never shrink, so a group
   * allowed to shrink would collapse below its content and the last tab would
   * paint over whatever the scroll laid out after it.
   */
  group: {
    position: "relative",
    display: "inline-flex",
    flex: "none",
    alignItems: "center",
    gap: space.s2,
  },
  groupAttached: { alignItems: "stretch" },

  /** Each tab's Reorder.Item wrapper. `relative` lets whileDrag's z-index
   *  lift the dragged tab. Desktop draws a short rule between quiet inactive
   *  tabs; the active surface supplies both of its edges, so the rule hides
   *  beside it. Phone capsules separate themselves. */
  item: {
    position: "relative",
    display: "inline-flex",
    flexShrink: 0,
    alignItems: "center",
    "::after": {
      content: '""',
      pointerEvents: "none",
      position: "absolute",
      top: "50%",
      right: `calc(-1 * ${space.s2})`,
      height: tabScale.rule,
      width: stroke.hairline,
      translate: "0 -50%",
      backgroundColor: color.divider,
      display: {
        default: null,
        ":last-child": "none",
        [SELECTED_CHILD]: "none",
        ":is([data-next-active])": "none",
        [media.phone]: "none",
      },
    },
  },
  /** Picked up: an inactive desktop tab has no surface of its own and would
   *  smear over every label it passes, so it lifts into an opaque chip. */
  itemDragging: {
    borderRadius: radius.pill,
    cursor: "grabbing",
    backgroundColor: color.panel,
    boxShadow: shadow.ringSm,
  },

  /**
   * An attached tab's wrapper. Where the active tab meets the sheet, its
   * border does not land on the row's hairline square: it curves outward and
   * becomes that hairline, so the tab and the sheet under it read as one
   * outlined shape.
   *
   * Each flare is a box at the tab's foot, just outside it, as wide and tall
   * as the tab's corner. The box is the curve's inside: transparent, so the
   * row shows through, with one rounded corner facing the tab. That corner's
   * two borders are the hairline, and a spread shadow the size of the box
   * fills the wedge outside it with the tab's fill (`--tab-fill`);
   * `clip-path: inset(0)` keeps the shadow inside the box. The box overlaps
   * the tab's own border by a pixel and sits above it, so the straight edge
   * turns into the curve without a step. The flare's corner and the tab's top
   * corners are the same radius in the same shape.
   *
   * The clip also drops the box's outer pixel column: a tab whose label is
   * not a whole number of pixels wide puts the next tab's flares on a
   * fractional x, where the shadow's antialiased edge showed as a pale
   * hairline. That column only holds the end of the bottom stroke, which the
   * outline under it repeats.
   *
   * They belong to this wrapper, not to the tab: a tab can clip itself (an
   * empty tab does, for its opening morph), and a flare is outside its box.
   */
  itemAttached: {
    position: "relative",
    display: "inline-flex",
    flexShrink: 0,
    alignItems: "stretch",
    "--tab-fill": tabScale.fill,
    "::before": {
      content: '""',
      pointerEvents: "none",
      position: "absolute",
      bottom: 0,
      right: "100%",
      translate: `${stroke.hairline} 0`,
      zIndex: 1,
      display: { default: "none", [SELECTED_CHILD]: "block" },
      width: tabScale.flare,
      height: tabScale.flare,
      borderBottomRightRadius: tabScale.radius,
      ["cornerShape"]: "var(--cs)",
      borderRightWidth: stroke.hairline,
      borderRightStyle: "solid",
      borderBottomWidth: stroke.hairline,
      borderBottomStyle: "solid",
      borderColor: tabScale.edge,
      boxShadow: tabScale.flareFill,
      clipPath: `inset(0 0 0 ${stroke.hairline})`,
    },
    "::after": {
      content: '""',
      pointerEvents: "none",
      position: "absolute",
      bottom: 0,
      left: "100%",
      translate: `calc(-1 * ${stroke.hairline}) 0`,
      zIndex: 1,
      display: { default: "none", [SELECTED_CHILD]: "block" },
      width: tabScale.flare,
      height: tabScale.flare,
      borderBottomLeftRadius: tabScale.radius,
      ["cornerShape"]: "var(--cs)",
      borderLeftWidth: stroke.hairline,
      borderLeftStyle: "solid",
      borderBottomWidth: stroke.hairline,
      borderBottomStyle: "solid",
      borderColor: tabScale.edge,
      boxShadow: tabScale.flareFill,
      clipPath: `inset(0 ${stroke.hairline} 0 0)`,
    },
  },
  itemAttachedColored: { "--tab-fill": tabScale.fillColored },
  /** The first tab has no flare on its left: it stands on the panel's left
   *  edge, so its side is that edge carried straight up, and the panel gives
   *  up its own corner under it (`--panel-tl`, WORKSPACE_SHELL). Not with the
   *  sidebar collapsed, where the strip starts further in. */
  itemAttachedLead: {
    "::before": {
      display: {
        default: "none",
        [SELECTED_CHILD]: {
          default: "none",
          [stylex.when.ancestor(
            ":is([data-sidebar-collapsed])",
            appBodyMarker,
          )]: "block",
        },
      },
    },
  },
  /** A split's right strip (`data-trailing-strip`) stands on the divider, the
   *  right page's left edge, with the sidebar collapsed or not. */
  itemAttachedLeadTrailing: { "::before": { display: "none" } },
  itemAttachedDragging: {
    cursor: "grabbing",
    borderTopLeftRadius: tabScale.radius,
    borderTopRightRadius: tabScale.radius,
    ["cornerShape"]: "var(--cs)",
    backgroundColor: color.panel,
    boxShadow: shadow.ringSm,
  },

  /**
   * Where the dragged tab will land: a thin insertion rule at the slot's
   * leading edge, a caret rather than a second chip. Above the dragged chip
   * on purpose: the chip follows the pointer while the slot snaps to whole
   * positions, so a caret painted underneath would vanish when the order
   * changes.
   */
  dropSlot: {
    pointerEvents: "none",
    position: "absolute",
    insetBlock: space.s8,
    zIndex: 5,
    animationName: {
      default: dropSlotIn,
      [media.reducedMotion]: "none",
    },
    animationDuration: motion.micro,
    animationTimingFunction: motion.ease,
    transitionProperty: { default: "left", [media.reducedMotion]: "none" },
    transitionDuration: motion.standard,
    transitionTimingFunction: motion.ease,
    "::after": {
      content: '""',
      position: "absolute",
      insetBlock: 0,
      left: 0,
      width: space.s2,
      borderRadius: radius.xs,
      backgroundColor: color.accent,
    },
  },

  /** Trailing controls pinned after the scroll on desktop. Attached, they
   *  follow the + instead of sitting at the far end of the row. */
  actions: {
    marginLeft: "auto",
    display: "flex",
    flex: "none",
    alignItems: "center",
    gap: space.s2,
  },
  actionsAttached: { marginLeft: 0, marginBottom: tabScale.lift },

  /* ── A tab ──────────────────────────────────────────────────────────── */

  /**
   * Everything a tab is regardless of state: a round pill on desktop and
   * phone alike, its type and the interaction transition. On a phone it is
   * one of the top bar's glass capsules.
   */
  tab: {
    position: "relative",
    display: "inline-flex",
    maxWidth: tabScale.maxWidth,
    flexShrink: 0,
    cursor: "pointer",
    alignItems: "center",
    gap: space.s6,
    whiteSpace: "nowrap",
    borderRadius: radius.pill,
    borderStyle: "solid",
    borderWidth: { default: 0, [media.phone]: stroke.hairline },
    borderColor: phone(color.headerControlEdge),
    paddingInline: space.s10,
    paddingBlock: space.s6,
    fontSize: text.label,
    boxShadow: { default: "none", [media.phone]: shadow.headerControl },
    transitionProperty: "background-color, color",
    transitionDuration: motion.micro,
    transitionTimingFunction: motion.ease,
  },
  inkStrong: { color: color.fg },
  inkQuiet: { color: hover(color.dim, color.fg) },
  /** The selected tab is the only ordinary desktop tab with a surface. Phone
   *  tabs are all glass: the selected one is the bright plate, the rest a
   *  dimmer wash. */
  surfaceActive: {
    backgroundColor: {
      ...hover(color.panel, color.hover),
      [media.phone]: tabScale.phoneSurfaceSelected,
    },
  },
  surfaceIdle: {
    backgroundColor: {
      ...hover(color.transparent, color.hover),
      [media.phone]: tabScale.phoneSurface,
    },
  },
  /** Custom colours stay visible as an explicit exception, on the hue's tint
   *  steps: the edge step (22) while active, soft (10) while not, one step up
   *  under the pointer. Translucent, so on a phone it lies over the glass. */
  surfaceColoredActive: {
    backgroundColor: hover(tint.tabColor22, tabScale.colorActiveHover),
  },
  surfaceColoredIdle: {
    backgroundColor: hover(tint.tabColor10, tabScale.colorHover),
  },
  /** Keep room at the end for a close that is always shown (an empty tab). */
  closeRoom: { paddingRight: desktop(space.s24) },

  /**
   * An attached tab. The active one is a piece of the sheet: its fill, a
   * hairline up both sides and over the top, and no bottom edge. The rest are
   * words on the row until they are pointed at, and then a pill floating
   * clear of the sheet. Every tab carries the border, in a colour or not, so
   * selecting one moves nothing.
   */
  tabAttached: {
    position: "relative",
    display: "inline-flex",
    maxWidth: tabScale.width,
    flexShrink: 0,
    cursor: "pointer",
    alignItems: "center",
    gap: space.s6,
    whiteSpace: "nowrap",
    borderWidth: stroke.hairline,
    borderStyle: "solid",
    paddingInline: space.s12,
    fontSize: text.label,
    boxShadow: "none",
    transitionProperty: "background-color, color",
    transitionDuration: motion.micro,
    transitionTimingFunction: motion.ease,
    "--tab-close-inset": tabScale.closeInsetAttached,
  },
  /** The label on the row's middle, the tab running on to the row's foot. */
  tabAttachedActive: {
    borderTopLeftRadius: tabScale.radius,
    borderTopRightRadius: tabScale.radius,
    ["cornerShape"]: "var(--cs)",
    borderBottomWidth: 0,
    paddingBottom: tabScale.liftActive,
    borderColor: tabScale.edge,
    backgroundColor: "var(--tab-fill)",
    "--tab-fill": tabScale.fill,
  },
  tabAttachedActiveColored: { "--tab-fill": tabScale.fillColored },
  /** 28px, centred on the row's line with the active tab's label. */
  tabAttachedIdle: {
    marginTop: tabScale.inactiveTop,
    marginBottom: tabScale.inactiveBottom,
    borderRadius: tabScale.radius,
    ["cornerShape"]: "var(--cs)",
    borderColor: color.transparent,
    backgroundColor: hover(color.transparent, color.hover),
  },
  tabAttachedIdleColored: {
    backgroundColor: hover(tint.tabColor10, tabScale.colorHover),
  },
  /** New-layout session tabs share one width, open or not, so selecting a
   *  tab never resizes it and never slides its neighbours. */
  widthShared: { width: tabScale.width, maxWidth: "none" },
  /** The only tab in an unsplit strip has the row to itself. */
  widthSolo: { width: tabScale.widthSolo, maxWidth: "none" },

  /** The label gives way inside the tab's cap and fades its end when it is
   *  genuinely clipped (`data-overflow`, measured by the component). */
  title: {
    display: "block",
    minWidth: 0,
    overflow: "hidden",
    maskImage: {
      default: null,
      ":is([data-overflow])": tabScale.titleFade,
    },
  },
  /** Close rides over the title's end on desktop, so pointing at the tab
   *  fades a wider end to keep both legible. */
  titleUnderClose: {
    maskImage: {
      default: null,
      ":is([data-overflow])": tabScale.titleFade,
      [media.desktop]: {
        default: null,
        [stylex.when.ancestor(":hover", sessionTabMarker)]:
          tabScale.titleFadeWide,
        [stylex.when.ancestor(":focus-within", sessionTabMarker)]:
          tabScale.titleFadeWide,
      },
    },
  },

  /** An icon-only view tab (Staging is a globe): the tab sizes to the glyph. */
  viewIcon: {
    display: "inline-flex",
    alignItems: "center",
    justifyContent: "center",
    lineHeight: leading.none,
  },

  /** Unsent draft in a sibling session. The title already reserves room for
   *  close, so the pencil uses that room on hover instead of sitting under
   *  close as it appears. */
  draft: {
    display: "inline-flex",
    flex: "none",
    alignItems: "center",
    color: color.dim,
    transitionProperty: fine({
      default: "translate",
      [media.reducedMotion]: "none",
    }),
    transitionDuration: fine(motion.micro),
    transitionTimingFunction: fine(motion.ease),
    translate: fine({
      default: null,
      [stylex.when.ancestor(":hover", sessionTabMarker)]: tabScale.draftShift,
      [stylex.when.ancestor(":focus-within", sessionTabMarker)]:
        tabScale.draftShift,
    }),
  },

  /** Teammates who have this tab open: a row of faces with a small gap
   *  rather than an overlapping pile, which would need a gap ring in each of
   *  the tab's five surfaces. */
  faces: {
    display: "flex",
    flex: "none",
    alignItems: "center",
    gap: space.s2,
  },
  face: { flexShrink: 0 },
  facesMore: {
    fontSize: text.meta,
    fontWeight: weight.regular,
    lineHeight: leading.none,
    color: color.dim,
  },
  /** The inline rename field gives way inside the tab's cap. */
  rename: { minWidth: 0 },
  contents: { display: "contents" },
  /** Where the open tab's ⋯ lands. The session page portals it in after it
   *  mounts, a frame or more after the tab turns active, so the slot holds
   *  the ⋯'s width until then: the tab takes its final size at once instead
   *  of growing again and pushing the tabs after it a second time. */
  menuSlot: {
    display: "inline-flex",
    alignItems: "center",
    minWidth: { default: null, ":empty": controlHeight.sm },
  },

  /* ── Per-tab close, and the trailing controls ─────────────────────── */

  /** Close on touch: in flow, always shown, bleeding into the padding. */
  closeSlot: {
    marginBlock: tabScale.bleedBlock,
    marginRight: tabScale.bleedEnd,
    display: "inline-flex",
    flexShrink: 0,
  },
  /** With a precise pointer every close shares one absolute position, so
   *  revealing one never changes the tab's width and never asks Motion to
   *  shuffle its siblings. */
  closeSlotOver: {
    position: fine("absolute"),
    right: fine(tabScale.closeInset),
    top: fine("50%"),
    zIndex: fine(1),
    // Longhands: StyleX ranks the slot's own `marginRight` above a `margin`.
    marginBlock: fine(0),
    marginRight: fine(0),
    translate: fine("0 -50%"),
    transitionProperty: fine("opacity"),
    transitionDuration: fine(motion.micro),
    transitionTimingFunction: fine(motion.ease),
  },
  /** A tab's close shows on hover, as browser tabs do, and on keyboard focus;
   *  the active tab always shows it. */
  closeSlotHidden: {
    pointerEvents: fine({
      default: "none",
      [stylex.when.ancestor(":hover", sessionTabMarker)]: "auto",
      ":has(:focus-visible)": "auto",
    }),
    opacity: fine({
      default: 0,
      [stylex.when.ancestor(":hover", sessionTabMarker)]: 1,
      ":has(:focus-visible)": 1,
    }),
  },
  /** The open tab's ⋯ and close, both always shown, in flow after the title. */
  inlineControls: {
    marginRight: tabScale.bleedEnd,
    marginLeft: "auto",
    display: "flex",
    flex: "none",
    alignItems: "center",
    gap: space.s2,
  },

  /** History reveals with the strip, on focus, and while its menu is open. A
   *  slot around the Button, which keeps its own hover and open wash. */
  historySlot: {
    display: "inline-flex",
    flexShrink: 0,
    alignSelf: "center",
    pointerEvents: fine({
      default: "none",
      [stylex.when.ancestor(":hover", tabStripMarker)]: "auto",
      ":has(:focus-visible)": "auto",
      ":has([data-popup-open])": "auto",
    }),
    opacity: fine({
      default: 0,
      [stylex.when.ancestor(":hover", tabStripMarker)]: 1,
      ":has(:focus-visible)": 1,
      ":has([data-popup-open])": 1,
    }),
    transitionProperty: fine("opacity"),
    transitionDuration: fine(motion.micro),
    transitionTimingFunction: fine(motion.ease),
  },

  /* ── The tab menus ──────────────────────────────────────────────────── */

  /** The tab menus are a step wider than a plain menu: their rows carry a
   *  branch name or a submenu. */
  menuWide: { minWidth: tabScale.menuWide },
  /**
   * The row of colour chips. A swatch click bubbles to the item, which closes
   * the menu; the item itself paints nothing. Passed as the item's `xstyle`,
   * so it replaces the item's own gap and highlight.
   */
  swatchRow: {
    flexWrap: "wrap",
    gap: 0,
    backgroundColor: {
      default: null,
      ":is([data-highlighted])": color.transparent,
    },
  },
  /** One chip: a true circle, not a squircle, ringed by a hairline that reads
   *  as a highlight on a saturated chip rather than a chrome border. The
   *  colour is data (lib/tab-colors), set inline. */
  swatch: {
    width: space.s20,
    height: space.s20,
    borderRadius: radius.pill,
    borderWidth: stroke.hairline,
    borderStyle: "solid",
    borderColor: tabScale.swatchEdge,
  },
  /** The "no colour" chip: an empty ring with a diagonal strike. */
  swatchNone: {
    position: "relative",
    backgroundColor: color.active,
    "::after": {
      content: '""',
      position: "absolute",
      inset: space.s4,
      rotate: "45deg",
      borderTopWidth: stroke.hairline,
      borderTopStyle: "solid",
      borderTopColor: color.faint,
    },
  },
});

export type TabState = {
  active: boolean;
  waiting: boolean;
  /** A user-chosen swatch, supplied inline as `--tab-color`. */
  colored: boolean;
  /** The new layout's tab, attached to the sheet under the window row. */
  attached?: boolean;
  calm?: boolean;
};

/** A new-layout session tab's fixed width: shared by every tab in the strip,
 *  or wider for a lone tab. */
export type TabWidth = "shared" | "solo";

const widthStyle = (width: TabWidth | undefined) =>
  width === "solo"
    ? tabStyles.widthSolo
    : width === "shared" && tabStyles.widthShared;

/** A tab's whole look for its state, in one `stylex.props` call so each
 *  state's colour set replaces the plain one rather than racing it. */
export function tabStyle(
  { active, waiting, colored, attached, calm }: TabState,
  { closeRoom = false, width }: { closeRoom?: boolean; width?: TabWidth } = {},
) {
  const ink = active || waiting ? tabStyles.inkStrong : tabStyles.inkQuiet;
  if (calm) {
    return [
      tabStyles.tab,
      tabStyles.calmTab,
      ink,
      colored
        ? active
          ? tabStyles.surfaceColoredActive
          : tabStyles.surfaceColoredIdle
        : active
          ? tabStyles.calmActive
          : tabStyles.calmIdle,
    ];
  }
  if (attached) {
    return [
      tabStyles.tabAttached,
      active ? tabStyles.tabAttachedActive : tabStyles.tabAttachedIdle,
      colored &&
        (active
          ? tabStyles.tabAttachedActiveColored
          : tabStyles.tabAttachedIdleColored),
      ink,
      closeRoom && tabStyles.closeRoom,
      widthStyle(width),
    ];
  }
  return [
    tabStyles.tab,
    // The phone's glass, under the capsule's own fill.
    header.glassEffects,
    ink,
    colored
      ? active
        ? tabStyles.surfaceColoredActive
        : tabStyles.surfaceColoredIdle
      : active
        ? tabStyles.surfaceActive
        : tabStyles.surfaceIdle,
    closeRoom && tabStyles.closeRoom,
    widthStyle(width),
  ];
}

/** The tab look as a class string, for the strips outside this area. */
export function tabClass(state: TabState): string {
  return sx(tabStyle(state));
}

/** Where a tab's close sits: over the title's end with a precise pointer,
 *  revealed with the tab (or always, `shown`), in flow on a phone. */
export function tabCloseSlot(phoneWidth: boolean, shown = false) {
  return [
    tabStyles.closeSlot,
    !phoneWidth && tabStyles.closeSlotOver,
    !phoneWidth && !shown && tabStyles.closeSlotHidden,
  ];
}

/* ── For the strips outside this area (the terminal panel) ─────────── */

export const TAB_SCROLL = sx(tabStyles.scroll);
export const TAB_GROUP = sx(tabStyles.group);
export const TAB_ITEM = `session-tab-reorder ${sx(tabStyles.item)}`;
export const TAB_TITLE = sx(tabStyles.title, tabStyles.titleUnderClose);
export const tabCloseSlotClass = (phoneWidth: boolean, shown = false) =>
  sx(tabCloseSlot(phoneWidth, shown));

/* ── Dots ───────────────────────────────────────────────────────────── */

/*
 * A session tab's running / needs-you dot is the sidebar's `StatusDot`
 * (ui/status), so a session reads the same in the strip as in the list. A
 * view tab's dot (the PR state on Review) is a `Dot` (ui/status) in the tone
 * its pane names.
 */

/**
 * What the dot means on a Review view-tab: the PR's state, plus the conflict
 * case, which is a mergeability flag rather than a state of its own. Panes
 * name it as a Dot tone (`ViewTab.dotTone`). Same tones as lib/sidebar-hover
 * gives these states in the row hover cards.
 */
export const PR_STATE_DOT_TONE = {
  OPEN: "green",
  MERGED: "purple",
  CLOSED: "red",
  CONFLICT: "yellow",
} as const satisfies Record<string, DotTone>;
