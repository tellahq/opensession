import * as stylex from "@stylexjs/stylex";
import type { Route } from "./app-route";
import { appBodyMarker } from "../ui/markers.stylex";
import { classString as sx } from "../ui/sx";
import {
  color,
  geometry,
  layer,
  media,
  motion,
  shadow,
  space,
  stroke,
  text,
  tint,
  weight,
} from "../ui/tokens.stylex";
import { paneScale } from "./shell.stylex";

/**
 * The application shell, in StyleX: what used to be `.app-body`,
 * `.workspace-shell`, `.detail-pane` and `.detail-topbar` in legacy.css.
 *
 * The shell has two complete layouts rather than one with tweaks. On desktop
 * it is two flush columns: the sidebar, then the workspace filling the rest
 * of the window, with a hairline seam and, in light, a soft shadow falling
 * back onto the sidebar. On phones the outer box dissolves (`display:
 * contents`) and the pane becomes an iOS-style page stack, absolutely
 * positioned and slid in from the right over the sidebar.
 *
 * Class names that stay on the markup as bare hooks, because things outside
 * this file name them:
 *
 *   · `app-body` + `sidebar-collapsed` / `mobile-detail`: base-platform.css
 *     hides the WCO nav pane and insets the session header from the
 *     collapsed sidebar's floating controls; the app body also carries the
 *     same state as `data-*` attributes for StyleX (`appBodyMarker`);
 *   · `detail-pane`: the same base-platform.css rules, and DETAIL_TOPBAR's
 *     divider, which stands down while a tab strip is in the pane;
 *   · `detail-topbar` / `detail-topbar-title`: base-platform.css insets the
 *     title past the traffic lights while the desktop sidebar is collapsed,
 *     a rule about a platform state. The title row also wears `wco-chrome`,
 *     the one name that makes a top-of-pane row draggable in the desktop
 *     shell.
 */

/* `stylex.when.ancestor(..., appBodyMarker)` below reads the app body's
   state: `[data-new-layout]` (the minibar is showing), `[data-sidebar-
   collapsed]` and `[data-mobile-detail]` (a phone is showing a page). StyleX
   compiles it only written inline in `stylex.create`. */

/** The new layout's panel under a window row that holds something: its
 *  outline starts at the row's bottom edge. Without one (or with only a
 *  page's own title, PaneTopRow's `inPanel`) the panel is the whole box. */
const ROW =
  ":is([data-new-layout] *):has([data-pane-top-row]:not([data-in-panel]) > :not(:empty))";
const NO_ROW =
  ":is([data-new-layout] *):not(:has([data-pane-top-row]:not([data-in-panel]) > :not(:empty)))";
/** That panel over the desktop shell's translucent material, and with the
 *  Glass look, whose chrome is a gradient no flat paint matches. */
const ROW_BACKDROP =
  ":is(html.material-backdrop [data-new-layout] *):has([data-pane-top-row]:not([data-in-panel]) > :not(:empty))";
const ROW_SEE_THROUGH =
  ":is(html:is(.material-backdrop, [data-material=glass]) [data-new-layout] *):has([data-pane-top-row]:not([data-in-panel]) > :not(:empty))";

/** The window row's height beside the minibar, keyed on the platform the
 *  way the desktop shell places its traffic lights. */
const BROWSER_ROW = ":is(html:not(.wco) [data-minibar] ~ *)";
const SHELL_ROW = ":is(html.wco [data-minibar] ~ *)";
const SHELL_FOLLOWS_ROW =
  ":is(html.wco.titlebar-follows-row [data-minibar] ~ *)";

export const appShellStyles = stylex.create({
  /**
   * The row under the top bar: sidebar + workspace. Desktop paints the shared
   * chrome material here so the sidebar sits on it, and an opaque sticky
   * header scrolls over the same colour instead of revealing a seam. Phones
   * get the page stack's positioning context instead, and the page colour.
   */
  body: {
    display: "flex",
    minHeight: 0,
    flex: 1,
    position: { default: null, [media.phone]: "relative" },
    overflow: { default: null, [media.phone]: "hidden" },
    backgroundColor: {
      default: color.sidebar,
      [media.phone]: color.page,
    },
    backgroundImage: {
      default: null,
      [media.desktop]:
        "linear-gradient(var(--sidebar-material), var(--sidebar-material))",
    },
  },

  /**
   * The new layout's window row is 38px, not 48: it holds tabs and a few
   * controls, and the sheet under it is where the room should go. Set on
   * the boxes beside the minibar because the variable is read all through
   * them. The desktop shell's row is set by its traffic lights: 48px in a
   * shell that cannot move them, 44px in one that can (PaneTopRow reports
   * the height).
   */
  rowHeight: {
    "--desktop-header-h": {
      default: null,
      [BROWSER_ROW]: paneScale.rowBrowser,
      [SHELL_ROW]: paneScale.rowShell,
      [SHELL_FOLLOWS_ROW]: paneScale.rowShellFollows,
    },
  },

  /**
   * The detail pane and its optional right panel as one object, flush to the
   * window. The only thing between it and the sidebar is the seam and, in
   * light, a subtle shadow (`--content-edge-shadow`, `none` in dark).
   * Above the sidebar's pinned labels, so their scroll-under washes cannot
   * cut the shadow.
   *
   * The new layout: the minibar, the sidebar and the window row are one grey
   * chrome, and the workspace is the only panel on it. A quiet one: a
   * hairline outline, one 4px gap to the window at the right and the bottom
   * (and the top, without a row), and the window's own corner at all four of
   * its corners. The outline is drawn over the content (`::before`) rather
   * than as a border, because the window row is inside this box and a border
   * would run up its sides; the active tab covers it. The top corners are
   * under the row, so the chrome is painted back over the content outside
   * each one (`::after`), or cut out of the box over a translucent window.
   *
   * `display: contents` on phones is load-bearing: dissolving the box gives
   * the pane and the fixed panel portal the layout their phone rules expect.
   */
  workspace: {
    position: "relative",
    zIndex: {
      default: layer.shellPane,
      // An open media viewer lifts the session input above its scrim,
      // which this box's stacking context would otherwise keep below it.
      ":is(html[data-lightbox-composer] *)": "auto",
    },
    display: { default: "flex", [media.phone]: "contents" },
    minHeight: 0,
    minWidth: 0,
    flex: 1,
    overflow: "hidden",
    borderLeftStyle: "solid",
    borderLeftColor: color.divider,
    borderLeftWidth: {
      default: stroke.hairline,
      [stylex.when.ancestor(":is([data-sidebar-collapsed])", appBodyMarker)]: 0,
      [stylex.when.ancestor(":is([data-new-layout])", appBodyMarker)]: 0,
    },
    backgroundColor: {
      default: color.page,
      [ROW_BACKDROP]: color.transparent,
    },
    backgroundImage: { default: null, [ROW_BACKDROP]: paneScale.backdropFill },
    boxShadow: {
      default: null,
      [media.desktop]: {
        default: geometry.contentEdgeShadow,
        [stylex.when.ancestor(":is([data-sidebar-collapsed])", appBodyMarker)]:
          "none",
        [stylex.when.ancestor(":is([data-new-layout])", appBodyMarker)]: "none",
      },
    },
    "--tab-edge": {
      default: null,
      [stylex.when.ancestor(":is([data-new-layout])", appBodyMarker)]:
        paneScale.edge,
    },
    marginRight: {
      default: null,
      [stylex.when.ancestor(":is([data-new-layout])", appBodyMarker)]: space.s4,
    },
    marginBottom: {
      default: null,
      [stylex.when.ancestor(":is([data-new-layout])", appBodyMarker)]: space.s4,
    },
    marginTop: { default: null, [NO_ROW]: space.s4 },
    borderBottomLeftRadius: {
      default: null,
      [stylex.when.ancestor(":is([data-new-layout])", appBodyMarker)]:
        paneScale.radius,
    },
    borderBottomRightRadius: {
      default: null,
      [stylex.when.ancestor(":is([data-new-layout])", appBodyMarker)]:
        paneScale.radius,
    },
    borderTopLeftRadius: { default: null, [NO_ROW]: paneScale.radius },
    borderTopRightRadius: { default: null, [NO_ROW]: paneScale.radius },
    ["cornerShape"]: "var(--cs)",
    mask: { default: null, [ROW_SEE_THROUGH]: paneScale.backdropCut },
    // The gaps between pages are chrome too (lib/pane-gap-classes): a
    // split's (SessionSplit) and the side panel's (PanelGap). Each is cut out
    // the same way: the gap itself, and the two pages' inner corners at
    // either end of it, from the box useShellHole measures.
    "--split-hole": {
      default: null,
      ":is([data-new-layout] *):has([data-tab-split])": paneScale.splitHole,
    },
    "--panel-hole": {
      default: null,
      ":is([data-new-layout] *):has([data-panel-gap])": paneScale.panelHole,
    },
    // The first tab stands on the panel's left edge. While it is the open
    // one its side is that edge carried straight up, so the panel has no
    // corner of its own there. Not with the sidebar collapsed, where the
    // strip starts further in.
    "--panel-tl": {
      default: null,
      [stylex.when.ancestor(":is([data-new-layout])", appBodyMarker)]:
        paneScale.radius,
      ":is(.app-body:not(.sidebar-collapsed) *):has([data-pane-top-row-tabs] [data-tab-strip]:not([data-trailing-strip]) .session-tab-reorder:first-child > [aria-selected=true])":
        space.s0,
    },
    // The same for a split's right page under its own strip (SessionSplit).
    "--split-tl": {
      default: null,
      [stylex.when.ancestor(":is([data-new-layout])", appBodyMarker)]:
        paneScale.radius,
      ":has([data-trailing-strip] .session-tab-reorder:first-child > [aria-selected=true])":
        space.s0,
    },
    "::before": {
      content: {
        default: null,
        [stylex.when.ancestor(":is([data-new-layout])", appBodyMarker)]: '""',
      },
      pointerEvents: "none",
      position: "absolute",
      inset: 0,
      top: { default: 0, [ROW]: paneScale.rowLine },
      zIndex: layer.shellOverlay,
      borderRadius: paneScale.radius,
      borderTopLeftRadius: "var(--panel-tl)",
      ["cornerShape"]: "var(--cs)",
      borderWidth: stroke.hairline,
      borderStyle: "solid",
      borderColor: "var(--tab-edge)",
    },
    "::after": {
      content: { default: null, [ROW]: '""' },
      display: { default: null, [ROW_SEE_THROUGH]: "none" },
      pointerEvents: "none",
      position: "absolute",
      insetInline: 0,
      top: paneScale.rowLine,
      zIndex: layer.shellOverlay,
      height: paneScale.radius,
      backgroundColor: color.sidebar,
      mask: paneScale.cornerPaint,
    },
  },
  /** The pane's share of the window row in the desktop shell (see
   *  `rowHeight`), and how far its line sits below the row's middle. */
  workspaceRow: {
    "--desktop-header-h": {
      default: null,
      [BROWSER_ROW]: paneScale.rowBrowser,
      [SHELL_ROW]: paneScale.paneRowShell,
      [SHELL_FOLLOWS_ROW]: paneScale.paneRowShellFollows,
    },
    "--row-drop": { default: null, [SHELL_ROW]: paneScale.rowDrop },
  },

  /**
   * The pane itself. `relative` anchors the floating re-open control that
   * appears when the desktop sidebar collapses.
   *
   * On phones it is a page pushed over the sidebar. `--pane-header-h` is how
   * much room the pane's own chrome (the docked tab strip, the transcript's
   * top padding) leaves for the top bar: under a floating
   * `.app-header-overlay` (home, a session) the bar covers the pane's first
   * `--header-h` pixels; on every other route the bar stays in flow above
   * the pane, which already starts below it. `position: fixed` chrome inside
   * the pane is viewport-relative and keeps using `--header-h`.
   */
  pane: {
    position: { default: "relative", [media.phone]: "absolute" },
    display: "flex",
    minHeight: 0,
    minWidth: 0,
    flex: 1,
    flexDirection: "column",
    inset: { default: null, [media.phone]: 0 },
    zIndex: { default: null, [media.phone]: layer.sticky },
    backgroundColor: { default: null, [media.phone]: color.page },
    "--pane-header-h": {
      default: null,
      [media.phone]: {
        default: geometry.headerHeight,
        ":is(.app:not(:has(.app-header-overlay)) *)": space.s0,
      },
    },
    // `transform`, which is what the transition beside it names, and what
    // the header animates with. The shadow rides the pushed state, or it
    // bleeds back onto the sidebar while the pane rests off the right edge.
    transform: {
      default: null,
      [media.phone]: {
        default: "translateX(100%)",
        [stylex.when.ancestor(":is([data-mobile-detail])", appBodyMarker)]:
          "translateX(0)",
      },
    },
    transitionProperty: { default: null, [media.phone]: "transform" },
    transitionDuration: { default: null, [media.phone]: motion.long },
    transitionTimingFunction: { default: null, [media.phone]: motion.ease },
    boxShadow: {
      default: null,
      [media.phone]: {
        default: null,
        [stylex.when.ancestor(":is([data-mobile-detail])", appBodyMarker)]:
          shadow.lg,
      },
    },
    // How much extra top room the phone's docked tab bar takes, for
    // everything inside the pane that starts below it. Only set when a strip
    // is really shown: a view tab, or a second session tab.
    "--strip-clearance": {
      default: null,
      [media.phone]: {
        default: null,
        ":has(.session-tab-view)": paneScale.stripClearance,
        ":has(.session-tab-reorder ~ .session-tab-reorder)":
          paneScale.stripClearance,
      },
    },
  },

  /**
   * The new layout's window row over the pane: the tab strip, then the
   * page's header (components/shell/PaneTopRow.tsx). The grey of the minibar
   * and the sidebar; over the desktop shell's translucent material it paints
   * nothing, so the window shows through. A container, so a split's strips
   * can line up with the columns under them. Hidden while it holds nothing.
   * A page's own title and controls with no tabs beside them are the top of
   * the panel, not chrome over it (`data-in-panel`).
   */
  paneTopRow: {
    containerType: "inline-size",
    position: "relative",
    display: {
      default: "flex",
      ":not(:has(> :not(:empty)))": "none",
    },
    minWidth: 0,
    flexShrink: 0,
    alignItems: "stretch",
    backgroundColor: {
      default: color.sidebar,
      ":is(html.material-backdrop *)": color.transparent,
      ":is([data-in-panel])": color.transparent,
    },
  },
  /** The strip's share of the row, which brings its own room at each end.
   *  With the sidebar collapsed the floating re-open control sits over the
   *  row's first 40px; the desktop shell adds its navigation cluster there
   *  (base-platform.css). A variable because a split's left strip takes it
   *  out of its own width (SplitTabRow). */
  paneTopRowTabs: {
    display: "flex",
    minWidth: 0,
    flex: 1,
    alignItems: "stretch",
    "--tabs-inset": {
      default: space.s0,
      [stylex.when.ancestor(":is([data-sidebar-collapsed])", appBodyMarker)]:
        space.s40,
    },
    paddingLeft: "var(--tabs-inset)",
  },
  /** The strip under the bar in the default layout. */
  stripSlot: { flexShrink: 0 },

  /** The floating re-open control while the desktop sidebar is collapsed,
   *  at the size and the spot the toggle has in the open sidebar's row. */
  reopen: {
    position: "absolute",
    top: {
      default: paneScale.reopenTop,
      [stylex.when.ancestor(":is([data-new-layout])", appBodyMarker)]:
        paneScale.reopenTopNew,
    },
    left: space.s8,
    zIndex: layer.float,
    display: "none",
  },
  reopenShown: {
    display: { default: "none", [media.desktop]: "inline-flex" },
  },
  /** In the new layout the toggle is one of the window row's 30px controls
   *  with a 22px glyph (NEW_LAYOUT_CHROME_CONTROLS): a condition on the app
   *  body, so it outranks the Button's own size. */
  reopenButton: {
    width: {
      default: null,
      [stylex.when.ancestor(":is([data-new-layout])", appBodyMarker)]:
        paneScale.chromeControl,
    },
    height: {
      default: null,
      [stylex.when.ancestor(":is([data-new-layout])", appBodyMarker)]:
        paneScale.chromeControl,
    },
    minHeight: {
      default: null,
      [stylex.when.ancestor(":is([data-new-layout])", appBodyMarker)]:
        paneScale.chromeControl,
    },
  },
  reopenGlyph: {
    width: {
      default: null,
      [stylex.when.ancestor(":is([data-new-layout])", appBodyMarker)]:
        paneScale.chromeGlyph,
    },
    height: {
      default: null,
      [stylex.when.ancestor(":is([data-new-layout])", appBodyMarker)]:
        paneScale.chromeGlyph,
    },
  },

  /**
   * The drop target outlined while a tab is dragged to the pane's edge to
   * split it: below the header and the strip, inert, as wide as the share
   * the dropped column would take (`--split-preview-share`).
   */
  dropPreview: {
    pointerEvents: "none",
    position: "absolute",
    top: paneScale.dropTop,
    bottom: space.s8,
    zIndex: layer.shellPane,
    width: paneScale.dropWidth,
    borderRadius: paneScale.radius,
    ["cornerShape"]: "var(--cs)",
    borderWidth: stroke.double,
    borderStyle: "solid",
    borderColor: color.accent,
    backgroundColor: tint.accent16,
    boxShadow: paneScale.dropInnerRing,
  },
  dropPreviewLeft: { left: space.s8 },
  dropPreviewRight: { right: space.s8 },

  /**
   * The hairline a chrome row grows once content has scrolled underneath it
   * (`data-scrolled`, hooks/useScrollEdge.ts). At rest a bar and the content
   * below it share one fill and no line is drawn. A pseudo-element rather
   * than a border, so it never jogs the content below it. Desktop only: on
   * phones the bar floats over the content and dissolves it with a mask.
   */
  scrollEdge: {
    position: "relative",
    "::after": {
      content: '""',
      pointerEvents: "none",
      position: "absolute",
      insetInline: 0,
      bottom: 0,
      height: stroke.hairline,
      backgroundColor: color.divider,
      opacity: {
        default: 0,
        [media.desktop]: { default: 0, ":is([data-scrolled])": 1 },
      },
      transitionProperty: "opacity",
      transitionDuration: motion.micro,
      transitionTimingFunction: motion.ease,
    },
  },

  /**
   * Top bar above the tab strip: the session's header portals in here on
   * session routes, other views render a plain title. Collapses where it
   * holds neither (Home), so it costs no vertical space. The desktop tab
   * strip overlaps its bottom edge, so the scroll hairline stands down
   * there. In the new layout's window row the hairline is the row's own,
   * and this bar takes what the strip beside it leaves, or all of it.
   */
  topbar: {
    display: { default: "flex", ":empty": "none" },
    minWidth: 0,
    flexShrink: 0,
    flexDirection: "column",
    alignItems: "stretch",
    flex: {
      default: null,
      ":is([data-new-layout] *):not([data-pane-top-row-tabs] ~ *)": 1,
      ":is([data-new-layout] [data-pane-top-row-tabs] ~ *)": "0 1 auto",
    },
    "::after": {
      content: {
        default: '""',
        ":is(.detail-pane:has(.session-tabs) *)": "none",
      },
      display: {
        default: null,
        [stylex.when.ancestor(":is([data-new-layout])", appBodyMarker)]: "none",
      },
    },
  },
  /** A focused phone review brings its own bar. */
  topbarPhoneHidden: {
    display: { default: "flex", ":empty": "none", [media.phone]: "none" },
  },

  /**
   * The plain title row. Matches the session header's and the sidebar brand
   * row's height so the three line up across the top of the app. It takes
   * the page's own fill and draws no line under itself; the wrapper grows
   * the hairline once something passes underneath. The row is drawn on
   * every route with a name, whether or not the name is showing: in the
   * desktop shell it is the window's titlebar.
   */
  title: {
    display: { default: "flex", [media.phone]: "none" },
    height: geometry.desktopHeaderHeight,
    alignItems: "center",
    paddingInline: space.s16,
    // Collapsed desktop sidebar: clear the floating re-open control and the
    // fallback nav/search cluster beside it.
    paddingLeft: {
      default: space.s16,
      [media.desktop]: {
        default: space.s16,
        [stylex.when.ancestor(":is([data-sidebar-collapsed])", appBodyMarker)]:
          paneScale.collapsedNav,
      },
    },
    backgroundColor: {
      default: color.page,
      [stylex.when.ancestor(":is([data-new-layout])", appBodyMarker)]:
        color.transparent,
    },
    fontSize: text.itemTitle,
    fontWeight: weight.strong,
    color: color.fg,
  },
  /** The title over a list page's centred column (Pull requests, Feed,
   *  Issues; Archived; the Library), so it lines up with the list below. The
   *  collapsed sidebar's inset still wins on the left. */
  titleColumnList: {
    marginInline: "auto",
    width: "100%",
    maxWidth: geometry.pageWide,
    paddingRight: space.s24,
    paddingLeft: {
      default: space.s24,
      [media.desktop]: {
        default: space.s24,
        [stylex.when.ancestor(":is([data-sidebar-collapsed])", appBodyMarker)]:
          paneScale.collapsedNav,
      },
    },
  },
  titleColumnArchived: {
    marginInline: "auto",
    width: "100%",
    maxWidth: geometry.pageDefault,
    paddingRight: space.s24,
    paddingLeft: {
      default: space.s24,
      [media.desktop]: {
        default: space.s24,
        [stylex.when.ancestor(":is([data-sidebar-collapsed])", appBodyMarker)]:
          paneScale.collapsedNav,
      },
    },
  },
  titleColumnLibrary: {
    marginInline: "auto",
    width: "100%",
    maxWidth: paneScale.libraryColumn,
    paddingRight: space.s48,
    paddingLeft: {
      default: space.s48,
      [media.desktop]: {
        default: space.s48,
        [stylex.when.ancestor(":is([data-sidebar-collapsed])", appBodyMarker)]:
          paneScale.collapsedNav,
      },
    },
  },
  /**
   * The trailing slot of that row: a page's own controls, portaled up out of
   * its column. `font-weight` because the row is a heading, and a search
   * field here would otherwise render its placeholder semibold.
   */
  actions: {
    marginLeft: "auto",
    display: { default: "flex", ":empty": "none" },
    minWidth: 0,
    alignItems: "center",
    gap: space.s8,
    paddingLeft: space.s16,
    fontWeight: weight.regular,
  },
  /** Pages whose controls fill the slot take the row beside the title. */
  actionsFill: {
    marginLeft: space.s16,
    flex: 1,
    // The slot's own `flex-shrink: 0` would otherwise outrank the shorthand.
    flexShrink: 1,
    paddingLeft: 0,
  },
  /**
   * The word inside that row, there only once the page's own heading has
   * gone (`data-shown`, hooks/useLargeTitle.ts). It rises the last few
   * pixels as it arrives, so the name reads as having moved up into the
   * bar. It gives way hard to the page's controls beside it.
   */
  titleText: {
    minWidth: 0,
    flexShrink: 100,
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
    translate: { default: `0 ${space.s4}`, ":is([data-shown])": "0 0" },
    opacity: { default: 0, ":is([data-shown])": 1 },
    transitionProperty: "opacity, translate",
    transitionDuration: motion.micro,
    transitionTimingFunction: motion.ease,
  },

  /** The right panel portals in here; `contents` makes the panel a
   *  full-height column of the shell beside the pane. */
  rightPanelSlot: { display: "contents" },
  /** Bottom spacer that lets the latest turn reach the top of the viewport.
   *  The scroll hook sets its height imperatively, without a transition. */
  turnSpacer: {
    pointerEvents: "none",
    height: 0,
    flexShrink: 0,
    overflowAnchor: "none",
  },
});

const s = appShellStyles;

/** The sidebar column beside the minibar (AppSidebar). */
export const NEW_LAYOUT_ROW_HEIGHT = sx(s.rowHeight);

/** The sidebar row a shell that can move its lights centres them on. */
export const NEW_LAYOUT_LIGHTS_ROW_PX = 44;

/**
 * The new layout's window-row controls beside the minibar: one size whether
 * the sidebar is open or closed, a 30px box with 22px glyphs, a step up from
 * the pane's own 28px controls. A hook: the controls are the sidebar's, so
 * base-platform.css sizes them from the row that carries this name. A
 * `[data-own-size]` slot (the server health readout) keeps its own sizes.
 */
export const NEW_LAYOUT_CHROME_CONTROLS = "new-layout-chrome-controls";

/** The app body: its look, behind the `app-body` hook other areas read
 *  (lib/app-body.ts adds the shell state). */
export const APP_BODY = `app-body ${sx(s.body)}`;
export const WORKSPACE_SHELL = sx(s.workspace, s.workspaceRow);
export const DETAIL_PANE = `detail-pane ${sx(s.pane)}`;
export const RIGHT_PANEL_SLOT = sx(s.rightPanelSlot);
export const SCROLL_EDGE_DIVIDER = sx(s.scrollEdge);
export const DETAIL_TOPBAR_TITLE_TEXT = sx(s.titleText);
export const TURN_SPACER = sx(s.turnSpacer);

/** List pages laid out in the pull request list's centred column: the bar's
 *  title takes the same column so it lines up with the list below. */
export const LIST_COLUMN_VIEWS: ReadonlySet<Route["view"]> = new Set<
  Route["view"]
>(["prs", "feed", "issues"]);

/** Pages whose controls fill the actions slot beside the title. */
export const TOPBAR_ACTION_VIEWS: ReadonlySet<Route["view"]> = new Set<
  Route["view"]
>(["prs", "issues", "archived"]);

/** AppContent's own boxes: the boot screen, the session column, the
 *  inline new-session card and the phone's floating +. */
export const appContentStyles = stylex.create({
  /** Before the app has anything to show: a full-height centred message. */
  boot: {
    display: "flex",
    height: geometry.fullHeight,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: color.page,
  },
  bootFailed: {
    flexDirection: "column",
    gap: space.s16,
    paddingInline: space.s24,
    textAlign: "center",
  },
  column: {
    display: "flex",
    minHeight: 0,
    flex: 1,
    flexDirection: "column",
  },
  fill: { flex: 1 },
  /** Opening a session: a bare accent arc, a size up from the page's. */
  sessionLoader: {
    width: space.s32,
    height: space.s32,
    color: color.accent,
  },
  fillShrink: { flex: 1, minHeight: 0 },
  /** With nothing to open, the page IS the new-session card. */
  inlinePalette: {
    alignItems: "center",
    justifyContent: "center",
    overflowY: "auto",
    paddingInline: space.s20,
    paddingBlock: space.s32,
  },
  inlinePaletteCard: {
    display: "flex",
    width: "100%",
    maxWidth: paneScale.inlinePaletteWidth,
    flexDirection: "column",
  },
  /** The phone's floating +, in the thumb corner of the root list: above
   *  the content, below the action sheet and the palettes. Its look is
   *  Button's `fab` size; this only places it. */
  fab: {
    position: { default: null, [media.phone]: "fixed" },
    right: { default: null, [media.phone]: space.s12 },
    bottom: { default: null, [media.phone]: paneScale.fabBottom },
    zIndex: { default: null, [media.phone]: layer.fab },
  },
});
