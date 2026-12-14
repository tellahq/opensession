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
import { chromeMaterial, paneScale, platform } from "./shell.stylex";
import { panelGapScale } from "./pane-gap.stylex";

/**
 * The application shell, in StyleX: what used to be `.app-body`,
 * `.workspace-shell`, `.detail-pane` and `.detail-topbar` in the old global stylesheet.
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
 *   · `app-body` + `sidebar-collapsed`: the platform conditions below
 *     (`:is(html.wco .app-body.sidebar-collapsed *)`) and the floating nav
 *     cluster read them; the app body also carries the same state as
 *     `data-*` attributes for StyleX (`appBodyMarker`);
 *   · `detail-pane`: the floating nav cluster (TitleBar) shows only inside
 *     it, and DETAIL_TOPBAR's divider stands down while a tab strip is in
 *     the pane;
 *   · `wco-chrome`: the one name that makes a top-of-pane row draggable in
 *     the desktop shell (base-platform.css).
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
/** The same panel while no media viewer is open. Its cut-out corners are a
 *  mask, and a mask makes a stacking context, which would keep the session
 *  input under the viewer's scrim (LIGHTBOX_COMPOSER_SELECTOR) while the
 *  viewer still leaves room for it. Under the scrim the corners cannot be
 *  seen, so the cut goes while it is up. */
const ROW_SEE_THROUGH_UNLIT =
  ":is(html:is(.material-backdrop, [data-material=glass]):not([data-lightbox-composer]) [data-new-layout] *):has([data-pane-top-row]:not([data-in-panel]) > :not(:empty))";

/** That panel over the macOS material while the sidebar is dragged, with no
 *  split in it. Every pointer move resizes the panel, and on macOS a masked
 *  box that changes size every frame is drawn without its mask now and
 *  then: the whole panel blinked out, or showed in bands, mid-drag. So for
 *  the drag the cut goes and the conversation's page is a rounded `::after`
 *  behind the content, ending where the side panel's gap starts. The side
 *  panel paints its own fill there, and its gap goes clear (PanelGap). A
 *  split's gap would need a second box, so a split keeps the cut. More
 *  specific than ROW_SEE_THROUGH_UNLIT and ROW_BACKDROP, so it wins. */
const SIDEBAR_DRAG_BACKDROP =
  ":is(html.material-backdrop:not([data-lightbox-composer]) body.resizing-sidebar [data-new-layout] *):has([data-pane-top-row]:not([data-in-panel]) > :not(:empty)):not(:has([data-tab-split]))";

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
    // Over the desktop shell's native backdrop the body owns the material
    // behind the sidebar and the window row. Until the app has something to
    // draw (`app-ready`, set as the launch splash comes down) it stays
    // opaque, or the desktop shows through where the window should be.
    // Glass keeps only a trace of the grey under its thinned chrome there.
    backgroundColor: {
      default: color.sidebar,
      [media.phone]: color.page,
      [media.desktop]: {
        default: color.sidebar,
        ":is(html.material-backdrop:not(.app-ready) *)": color.sidebar,
        ":is(html.material-backdrop.app-ready:not([data-material=glass]) *)": {
          default: chromeMaterial.backdropFill,
          [media.reducedTransparency]: color.sidebar,
        },
        ":is(html.material-backdrop.app-ready[data-material=glass] *)":
          chromeMaterial.backdropGlassFill,
      },
    },
    // Glass: the tinted chrome, fixed to the window so the body and the
    // window row read as one sheet.
    backgroundImage: {
      default: null,
      ":is(html[data-material=glass] *)": chromeMaterial.glassChrome,
      [media.desktop]: {
        default:
          "linear-gradient(var(--sidebar-material), var(--sidebar-material))",
        ":is(html[data-material=glass] *)": chromeMaterial.glassChrome,
        ":is(html.material-backdrop:not(.app-ready):not([data-material=glass]) *)":
          "none",
        ":is(html.material-backdrop.app-ready:not([data-material=glass]) *)": {
          default: chromeMaterial.backdropSheen,
          [media.reducedTransparency]: "none",
        },
      },
    },
    backgroundAttachment: {
      default: null,
      ":is(html[data-material=glass] *)": "fixed",
    },
    // Glass: the workspace panel's shadow on the chrome. The panel clips
    // what is inside it and carries the window row above its top edge, so it
    // cannot cast its own; a layer anchored to it, just under it, does. It
    // covers the panel from the row's foot (or its own top, with no row) and
    // paints only outside itself. Without anchor positioning it draws
    // nothing.
    "::after": {
      content: {
        default: null,
        [media.desktop]: {
          default: null,
          ":is(html[data-material=glass] *):has(> [data-minibar])": '""',
        },
      },
      position: "fixed",
      zIndex: chromeMaterial.paneShadowLayer,
      pointerEvents: "none",
      top: chromeMaterial.paneShadowTop,
      right: chromeMaterial.paneShadowRight,
      bottom: chromeMaterial.paneShadowBottom,
      left: chromeMaterial.paneShadowLeft,
      borderRadius: paneScale.radius,
      ["cornerShape"]: "var(--cs)",
      boxShadow: chromeMaterial.paneShadow,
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
    // Glass: the workspace panel's own shadow is a layer on the app body
    // anchored to it (`body`'s `::after`).
    anchorName: {
      default: null,
      [media.desktop]: {
        default: null,
        ":is(html[data-material=glass] [data-minibar] ~ *)": "--glass-pane",
      },
    },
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
    backgroundImage: {
      default: null,
      [ROW_BACKDROP]: paneScale.backdropFill,
      [SIDEBAR_DRAG_BACKDROP]: "none",
    },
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
    mask: {
      default: null,
      [ROW_SEE_THROUGH_UNLIT]: paneScale.backdropCut,
      [SIDEBAR_DRAG_BACKDROP]: "none",
    },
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
    // While the side panel's gap handle is hovered or dragged, the cut
    // leaves its lit line standing down the middle of the gap.
    "--panel-hole-line": {
      default: null,
      ":has([data-panel-gap-handle]:hover)": {
        default: null,
        [media.hover]: panelGapScale.handleLine,
      },
      ":is(body.resizing-panel *)": panelGapScale.handleLine,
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
      display: {
        default: null,
        [ROW_SEE_THROUGH]: "none",
        [SIDEBAR_DRAG_BACKDROP]: "block",
      },
      pointerEvents: "none",
      position: "absolute",
      left: 0,
      right: { default: 0, [SIDEBAR_DRAG_BACKDROP]: paneScale.dragPageRight },
      top: paneScale.rowLine,
      bottom: { default: null, [SIDEBAR_DRAG_BACKDROP]: 0 },
      zIndex: { default: layer.shellOverlay, [SIDEBAR_DRAG_BACKDROP]: -1 },
      height: { default: paneScale.radius, [SIDEBAR_DRAG_BACKDROP]: "auto" },
      backgroundColor: {
        default: color.sidebar,
        [SIDEBAR_DRAG_BACKDROP]: color.page,
      },
      mask: { default: paneScale.cornerPaint, [SIDEBAR_DRAG_BACKDROP]: "none" },
      borderTopLeftRadius: {
        default: null,
        [SIDEBAR_DRAG_BACKDROP]: paneScale.panelCorner,
      },
      borderTopRightRadius: {
        default: null,
        [SIDEBAR_DRAG_BACKDROP]: paneScale.radius,
      },
      borderBottomLeftRadius: {
        default: null,
        [SIDEBAR_DRAG_BACKDROP]: paneScale.radius,
      },
      borderBottomRightRadius: {
        default: null,
        [SIDEBAR_DRAG_BACKDROP]: paneScale.radius,
      },
      ["cornerShape"]: "var(--cs)",
    },
  },
  /** The pane's share of the window row: all of it (see `rowHeight`), and
   *  in the desktop shell's taller row a little more room over the tabs. */
  workspaceRow: {
    "--desktop-header-h": {
      default: null,
      [BROWSER_ROW]: paneScale.rowBrowser,
      [SHELL_ROW]: paneScale.rowShell,
      [SHELL_FOLLOWS_ROW]: paneScale.rowShellFollows,
      // The document starts below the window edge. Subtract the inset on
      // both sides so its controls stay aligned with the sidebar icons.
      [stylex.when.ancestor(":is([data-single-sidebar])", appBodyMarker)]:
        `calc(${paneScale.rowSingleSidebar} - 2 * ${space.s4})`,
    },
    "--row-tab-top": { default: null, [SHELL_ROW]: paneScale.tabTopShell },
  },

  /**
   * The pane itself. `relative` anchors the floating re-open control that
   * appears when the desktop sidebar collapses.
   *
   * On phones it is a page pushed over the sidebar. `--pane-header-h` is how
   * much room the pane's own chrome (the docked tab strip, the transcript's
   * top padding) leaves for the top bar: under a floating bar
   * (`.app[data-header-overlay]`: home, a session) it covers the pane's first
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
        ":is(.app:not([data-header-overlay]) *)": space.s0,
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
    // Glass paints the chrome here too, unless the row is a page's own
    // title inside the panel. Over the native backdrop it paints nothing of
    // its own, or it would double over the body behind it.
    backgroundImage: {
      default: null,
      ":is(html[data-material=glass] *):not([data-in-panel])":
        chromeMaterial.glassChrome,
      [media.desktop]: {
        default: null,
        ":is(html.material-backdrop[data-material=glass] *)": "none",
      },
    },
    backgroundAttachment: {
      default: null,
      ":is(html[data-material=glass] *):not([data-in-panel])": "fixed",
    },
    // The window row is what the panel hangs from: its shadow starts here.
    anchorName: {
      default: null,
      [media.desktop]: {
        default: null,
        ":is(html[data-material=glass] *):not([data-in-panel])": "--glass-row",
      },
    },
  },
  /** The strip's share of the row, which brings its own room at each end.
   *  With the sidebar collapsed the floating re-open control sits over the
   *  row's first 40px; the desktop shell adds its navigation cluster there
   *  (below). A variable because a split's left strip takes it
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
      // In the desktop shell it also clears what the minibar leaves of the
      // traffic lights, then the floating controls.
      ":is(html.wco .app-body.sidebar-collapsed *)": platform.tabsInsetMinibar,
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
    // The open sidebar's brand row clears the traffic lights the same way,
    // so collapsing does not move the panel icon sideways. Beside the
    // minibar only what it leaves of them.
    left: {
      default: space.s8,
      ":is(html.wco *):not(:is([data-minibar] ~ * *))": platform.reopenLeft,
      ":is(html.wco [data-minibar] ~ * *)": platform.reopenLeftMinibar,
    },
    zIndex: layer.float,
    display: "none",
    // A sibling of the draggable header, not inside it, so it opts out of
    // the window's drag region itself.
    WebkitAppRegion: {
      default: null,
      ":is(html:is(.wco, .desktop-shell) *)": "no-drag",
    },
    appRegion: {
      default: null,
      ":is(html:is(.wco, .desktop-shell) *)": "no-drag",
    },
    ["cornerShape"]: "var(--cs)",
  },
  reopenShown: {
    display: { default: "none", [media.desktop]: "inline-flex" },
  },
  /** In the new layout the toggle is one of the window row's 30px controls
   *  with a 22px glyph (ui/control-scale `window`): a condition on the app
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
  /** A side panel tab dragged over the pane: the whole pane takes it. */
  dropPreviewFull: { left: space.s8, right: space.s8, width: "auto" },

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
        ":is(.detail-pane[data-session-tabs] *)": "none",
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
      // In the desktop shell the pane starts under the traffic lights.
      ":is(html.wco .app-body.sidebar-collapsed *):not(:is([data-minibar] ~ * *))":
        platform.collapsedInset,
      ":is(html.wco .app-body.sidebar-collapsed [data-minibar] ~ * *)":
        platform.collapsedInsetMinibar,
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

/** The app body: its look, behind the `app-body` hook other areas read
 *  (lib/app-body.ts adds the shell state). */
export const APP_BODY = `app-body ${sx(s.body)}`;
export const WORKSPACE_SHELL = sx(s.workspace, s.workspaceRow);
export const DETAIL_PANE = `detail-pane ${sx(s.pane)}`;
export const RIGHT_PANEL_SLOT = sx(s.rightPanelSlot);
export const SCROLL_EDGE_DIVIDER = sx(s.scrollEdge);
export const DETAIL_TOPBAR_TITLE_TEXT = sx(s.titleText);
export const TURN_SPACER = sx(s.turnSpacer);

/** Routes whose page heads itself with a `Page` (ui/page.tsx): the app's
 *  plain title row stays out of their way, so the page's header row is the
 *  top of the panel. `new` is the New session dialog over the home page,
 *  which names itself. */
export const PAGE_VIEWS: ReadonlySet<Route["view"]> = new Set<Route["view"]>([
  "prs",
  "feed",
  "issues",
  "archived",
  "inbox",
  "tasks",
  "meetings",
  "new",
]);

/** AppContent's own boxes: the boot screen, the session column, the
 *  inline new-session card and the phone's floating +. */
export const appContentStyles = stylex.create({
  /** The app root under the boot overlays. Over the desktop shell's native
   *  backdrop it stays clear so the material shows, opaque until the app is
   *  ready (or for reduced transparency), and blurs as a palette opens
   *  (the blur itself is in base-platform.css, keyed on the palette). */
  app: {
    display: "flex",
    flexDirection: "column",
    height: "100%",
    backgroundColor: {
      default: null,
      [media.desktop]: {
        default: null,
        ":is(html.material-backdrop *)": {
          default: color.transparent,
          [media.reducedTransparency]: color.sidebar,
        },
        ":is(html.material-backdrop:not(.app-ready) *)": color.sidebar,
      },
    },
    transitionProperty: {
      default: null,
      [media.desktop]: {
        default: null,
        ":is(html.material-backdrop *)": "filter",
      },
    },
    transitionDuration: {
      default: null,
      [media.desktop]: {
        default: null,
        ":is(html.material-backdrop *)": motion.micro,
      },
    },
    transitionTimingFunction: {
      default: null,
      [media.desktop]: {
        default: null,
        ":is(html.material-backdrop *)": motion.easeOut,
      },
    },
  },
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
  /** Opening a session: the pane, with the arc in its middle. */
  sessionLoading: {
    display: "flex",
    flex: 1,
    minHeight: 0,
    alignItems: "center",
    justifyContent: "center",
  },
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
