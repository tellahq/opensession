import * as stylex from "@stylexjs/stylex";
import {
  color,
  corner,
  geometry,
  layer,
  media,
  motion,
  radius,
  shadow,
  space,
  stroke,
  text,
  tint,
} from "../ui/tokens.stylex";
import { appBodyMarker } from "../ui/markers.stylex";
import { sidePanel, workspaceMedia } from "./workspace.stylex";
import { chromeMaterial, paneScale } from "./shell.stylex";
import { focusStyles } from "../ui/focus-styles";
import { classString } from "../ui/sx";

/**
 * The session's right-hand workspace panel — what used to be the `panel-*`
 * family in the old global stylesheet.
 *
 * The panel is one surface with two shapes: a resizable column beside the
 * transcript on desktop, and a fixed overlay column from 920px down. Both the
 * shell (shared with WorkspacePane's standing info panel) and the contents —
 * drag handle, tab strip, body — live here.
 *
 * It had a third shape, a full-width bottom sheet on phones, and that is gone
 * rather than migrated: neither call site renders below 720px.
 *
 * `sessionPanel` holds the styles; the `PANEL_*` strings are the same styles
 * as class names, for SidePanelHost, the subagent pane and the side panel's
 * resize hook, which still compose them as strings. Where a caller adds one
 * string to another (a tab and its active state, the shell and its entrance)
 * the two never set the same property in the same state.
 */

/** A drag of the panel's edge is under way (useSidePanel sets the class on
 *  <body>, which React never renders). */
const RESIZING = ":is(body.resizing-panel *)";
/** The sidebar's edge is being dragged over the desktop shell's material.
 *  More specific than GLASS_PANEL_BACKDROP and MATERIAL, so it wins. */
const SIDEBAR_DRAG_BACKDROP =
  ":is(html.material-backdrop body.resizing-sidebar [data-new-layout] [data-minibar] ~ [data-workspace-shell] *)";
/** The active tab (`PANEL_TAB_ACTIVE` carries the hook). */
const RESTING_TAB = ":not(.panel-tab-active)";
/** The desktop shell paints its own see-through material behind the app. */
const MATERIAL = ":is(html.material-backdrop *)";
/** The Glass look's workspace panel (desktop, beside the minibar): the side
 *  panel is the same card as the conversation beside it. */
const GLASS_PANEL =
  ":is(html[data-material=glass] [data-minibar] ~ [data-workspace-shell] *)";
const GLASS_PANEL_BACKDROP =
  ":is(html.material-backdrop[data-material=glass] [data-minibar] ~ [data-workspace-shell] *)";
const GLASS_PANEL_FLAT =
  ":is(html[data-material=glass]:not(.material-backdrop) [data-minibar] ~ [data-workspace-shell] *)";
/** Its tab strip, a direct child of the panel. */
const GLASS_PANEL_TABS =
  ":is(html[data-material=glass] [data-minibar] ~ [data-workspace-shell] .viewer-panel > *)";
const GLASS_PANEL_TABS_BACKDROP =
  ":is(html.material-backdrop[data-material=glass] [data-minibar] ~ [data-workspace-shell] .viewer-panel > *)";

const growIn = stylex.keyframes({
  from: { width: 0, minWidth: 0, opacity: 0 },
});

export const sessionPanel = stylex.create({
  /**
   * The panel shell itself. `viewer-panel` stays on the markup as a hook:
   * lib/pr-tone-classes.ts reaches into it to size the PR strip inside the
   * panel, and its Glass tab strip below reads it.
   *
   * A width change the person did not drag (opening Review or Browser, which
   * take half the window, or going back to a tool tab) glides rather than
   * jumps. The drag itself stays 1:1 with the pointer. The opacity is in the
   * list for the entrance (`enter`); nothing else changes it.
   *
   * From 920px down it stops being a column in the layout and becomes an
   * overlay over the session, anchored under the top bar (--header-h is 0 on
   * desktop, the bar's height on a phone) with `overlay` dimming behind it.
   */
  shell: {
    containerType: "inline-size",
    position: { default: "relative", [workspaceMedia.paneNarrow]: "fixed" },
    display: "flex",
    minHeight: 0,
    width: {
      default: sidePanel.width,
      [workspaceMedia.paneNarrow]: sidePanel.overlayWidth,
    },
    maxWidth: {
      default: sidePanel.maxWidth,
      [workspaceMedia.paneNarrow]: "none",
    },
    minWidth: { default: sidePanel.minWidth, [workspaceMedia.paneNarrow]: 0 },
    flexShrink: 0,
    flexDirection: "column",
    borderLeftStyle: "solid",
    borderColor: color.divider,
    ["cornerShape"]: "var(--cs)",
    "--bg-panel": "var(--panel-plate)",
    transitionProperty: {
      default: "width, min-width, opacity",
      [RESIZING]: "none",
    },
    transitionTimingFunction: motion.ease,
    transitionDuration: motion.long,
    top: { default: null, [workspaceMedia.paneNarrow]: geometry.headerHeight },
    right: { default: null, [workspaceMedia.paneNarrow]: 0 },
    bottom: { default: null, [workspaceMedia.paneNarrow]: 0 },
    zIndex: { default: null, [workspaceMedia.paneNarrow]: layer.shellOverlay },
    boxShadow: { default: null, [workspaceMedia.paneNarrow]: shadow.lg },
  },
  // Inside the document the page already paints the background. Only the
  // overlay needs its own opaque fill, including behind its tabs.
  document: {
    borderLeftWidth: stroke.hairline,
    backgroundColor: {
      default: color.transparent,
      [workspaceMedia.paneNarrow]: color.page,
    },
  },
  window: {
    // The new layout parts it from the conversation with a gap of window
    // chrome instead (PanelGap), and its tab strip is the window row carried
    // across it (`tabs`).
    borderLeftWidth: {
      default: stroke.hairline,
      [workspaceMedia.paneWide]: {
        default: stroke.hairline,
        [stylex.when.ancestor(":is([data-new-layout])", appBodyMarker)]: 0,
      },
    },
    // Glass: its tab strip is chrome, carrying the window row across, and
    // the seam to the conversation starts under it.
    borderLeftColor: {
      default: null,
      [media.desktop]: { default: null, [GLASS_PANEL]: color.transparent },
    },
    // Over the desktop shell's see-through material the strip paints
    // nothing, so the panel's own fill starts on the row's bottom line (the
    // workspace outline) rather than behind the strip, where it read as a
    // white band.
    backgroundColor: {
      default: color.panelSurface,
      [workspaceMedia.paneWide]: {
        default: color.panelSurface,
        [MATERIAL]: {
          default: color.panelSurface,
          [stylex.when.ancestor(":is([data-new-layout])", appBodyMarker)]:
            color.transparent,
        },
      },
      [media.desktop]: {
        default: color.panelSurface,
        [GLASS_PANEL]: color.transparent,
      },
    },
    // Glass draws the seam and the tinted surface below the row itself.
    // While the sidebar is dragged the panel also paints the workspace
    // panel's fill under its own (SIDEBAR_DRAG_BACKDROP).
    backgroundImage: {
      default: null,
      [SIDEBAR_DRAG_BACKDROP]: sidePanel.dragFill,
      [workspaceMedia.paneWide]: {
        default: null,
        [MATERIAL]: {
          default: null,
          [stylex.when.ancestor(":is([data-new-layout])", appBodyMarker)]:
            sidePanel.fillBelowStrip,
        },
      },
      [media.desktop]: {
        default: null,
        [GLASS_PANEL_FLAT]: chromeMaterial.panelImages,
        [GLASS_PANEL_BACKDROP]: {
          default: chromeMaterial.panelImages,
          [workspaceMedia.paneWide]: sidePanel.fillBelowStrip,
        },
      },
    },
    backgroundPosition: {
      default: null,
      [media.desktop]: {
        default: null,
        [GLASS_PANEL]: chromeMaterial.panelPosition,
      },
    },
    backgroundSize: {
      default: null,
      [media.desktop]: {
        default: null,
        [GLASS_PANEL]: chromeMaterial.panelSize,
      },
    },
    backgroundRepeat: {
      default: null,
      [media.desktop]: {
        default: null,
        [GLASS_PANEL]: chromeMaterial.panelRepeat,
      },
    },
    backgroundOrigin: {
      default: null,
      [media.desktop]: {
        default: null,
        [GLASS_PANEL]: chromeMaterial.panelBox,
      },
    },
    backgroundClip: {
      default: null,
      [media.desktop]: {
        default: null,
        [GLASS_PANEL]: chromeMaterial.panelBox,
      },
    },
    // While the sidebar is dragged over the macOS material the workspace
    // panel's cut is off (app-shell-classes `SIDEBAR_DRAG_BACKDROP`), so the
    // panel paints its own fill and rounds its own corner by the gap.
    borderBottomLeftRadius: {
      default: null,
      [SIDEBAR_DRAG_BACKDROP]: paneScale.radius,
    },
  },

  /** An action just opened the panel: it grows in from nothing, at the
   *  shell's own pace. */
  enter: {
    overflow: "hidden",
    animationName: growIn,
    animationDuration: motion.long,
    animationTimingFunction: motion.ease,
  },

  /** The panel's left-edge drag handle (PanelEdgeHandle): a 2px line that
   *  lights under the pointer, and stays lit while the drag runs. The new
   *  layout drags the panel by the gap before it instead (PanelGap), so the
   *  edge has none while the gap shows. */
  resize: {
    position: "absolute",
    top: 0,
    left: `-${space.s4}`,
    zIndex: sidePanel.resizeLayer,
    height: "100%",
    width: space.s8,
    cursor: "col-resize",
    "::after": {
      content: '""',
      position: "absolute",
      insetBlock: 0,
      left: space.s4,
      width: space.s2,
      backgroundColor: {
        default: color.transparent,
        ":is(body:not(.resizing-panel) *):hover": {
          default: null,
          [media.hover]: color.lineStrong,
        },
        [RESIZING]: color.faint,
      },
      transitionProperty: "background-color",
      transitionTimingFunction: motion.ease,
      transitionDuration: motion.micro,
    },
  },
  gapResize: {
    display: { default: null, [workspaceMedia.paneWide]: "none" },
  },

  /** Where a dragged tab would land. */
  dropPreview: {
    pointerEvents: "none",
    position: "absolute",
    inset: space.s8,
    zIndex: sidePanel.dropPreviewLayer,
    borderRadius: radius.control,
    ["cornerShape"]: corner.squircle,
    borderStyle: "solid",
    borderWidth: stroke.double,
    borderColor: color.accent,
    backgroundColor: tint.accent16,
  },

  /** The page under the strip: it scrolls, and isolates its stacking. */
  body: {
    isolation: "isolate",
    minHeight: 0,
    flex: "1",
    overflowY: "auto",
  },

  /** The tab strip, the height of the window's header row. */
  tabs: {
    display: "flex",
    height: geometry.desktopHeaderHeight,
    flexShrink: 0,
    alignItems: "center",
    gap: space.s4,
    paddingInline: space.s8,
  },
  windowTabs: {
    borderBottomStyle: "solid",
    // The new layout: the window row carried across the panel, in the
    // chrome (nothing of its own over the desktop shell's see-through
    // material). The panel's page starts on the row's bottom line, which is
    // the workspace outline.
    borderBottomWidth: {
      default: stroke.hairline,
      [workspaceMedia.paneWide]: {
        default: stroke.hairline,
        [stylex.when.ancestor(":is([data-new-layout])", appBodyMarker)]: 0,
      },
    },
    borderColor: color.divider,
    // Glass: the window row's chrome, over the panel's own left border.
    borderBottomColor: {
      default: null,
      [media.desktop]: { default: null, [GLASS_PANEL_TABS]: color.transparent },
    },
    marginLeft: {
      default: null,
      [media.desktop]: {
        default: null,
        [GLASS_PANEL_TABS]: chromeMaterial.panelTabsBleed,
      },
    },
    backgroundColor: {
      default: null,
      [workspaceMedia.paneWide]: {
        default: null,
        [stylex.when.ancestor(":is([data-new-layout])", appBodyMarker)]:
          color.sidebar,
        [MATERIAL]: {
          default: null,
          [stylex.when.ancestor(":is([data-new-layout])", appBodyMarker)]:
            color.transparent,
        },
      },
    },
    // Over the desktop shell's material the body already paints the
    // thinned chrome behind a column panel's strip, as it does behind the
    // window row (paneTopRow), so a second coat read as a darker band. The
    // floating panel still needs its own.
    backgroundImage: {
      default: null,
      [media.desktop]: {
        default: null,
        [GLASS_PANEL_TABS]: chromeMaterial.glassChrome,
        [GLASS_PANEL_TABS_BACKDROP]: {
          default: chromeMaterial.glassChrome,
          [workspaceMedia.paneWide]: "none",
        },
      },
    },
    backgroundAttachment: {
      default: null,
      [media.desktop]: { default: null, [GLASS_PANEL_TABS]: "fixed" },
    },
  },

  /** One tab's plate. In a narrow panel the label goes and the glyph
   *  centres. */
  tab: {
    display: "flex",
    minWidth: 0,
    flexShrink: 0,
    alignItems: "center",
    justifyContent: { default: null, [workspaceMedia.panelNarrow]: "center" },
    gap: space.s4,
    borderRadius: radius.pill,
    ["cornerShape"]: "round",
    paddingInline: {
      default: space.s8,
      [workspaceMedia.panelNarrow]: space.s4,
    },
    paddingBlock: space.s4,
    fontSize: text.label,
    color: {
      default: null,
      [RESTING_TAB]: color.dim,
      ":hover": { default: null, [media.hover]: color.fg },
    },
    backgroundColor: {
      default: null,
      ":hover": { default: null, [media.hover]: color.hover },
    },
    transitionProperty:
      "color, background-color, border-color, outline-color, text-decoration-color, fill, stroke",
    transitionTimingFunction: motion.ease,
    transitionDuration: motion.micro,
  },
  tabActive: {
    backgroundColor: color.hover,
    color: color.fg,
  },
  /** A tab's label, which truncates. */
  tabSelect: { maxWidth: sidePanel.tabMaxWidth },

  /** The new-tab page's list of what the panel can hold. */
  newRows: {
    display: "grid",
    gap: geometry.hairline,
    overflow: "hidden",
    borderRadius: radius.control,
    ["cornerShape"]: corner.squircle,
    backgroundColor: color.panel,
    padding: space.s4,
  },

  /** The dim behind the overlay column, from 920px down. */
  overlay: {
    display: { default: "none", [workspaceMedia.paneNarrow]: "block" },
    position: { default: null, [workspaceMedia.paneNarrow]: "fixed" },
    inset: {
      default: null,
      [workspaceMedia.paneNarrow]: sidePanel.overlayInset,
      [media.phone]: 0,
    },
    zIndex: {
      default: null,
      [workspaceMedia.paneNarrow]: layer.shellPane,
      [media.phone]: layer.drawer,
    },
    backgroundColor: {
      default: null,
      [workspaceMedia.paneNarrow]: tint.black45,
      [media.phone]: tint.black50,
    },
  },
});

/** The shell's hook class (see `sessionPanel.shell`). */
export const PANEL_SHELL_HOOK = "viewer-panel";
export function panelShellStyles(calm: boolean, entering: boolean) {
  return [
    sessionPanel.shell,
    calm ? sessionPanel.document : sessionPanel.window,
    entering && sessionPanel.enter,
  ];
}
export function panelTabsStyles(calm: boolean) {
  return [sessionPanel.tabs, !calm && sessionPanel.windowTabs];
}
export const PANEL_DROP_PREVIEW = classString(sessionPanel.dropPreview);
export const PANEL_BODY = classString(sessionPanel.body);
export const PANEL_TAB = classString(sessionPanel.tab, focusStyles.ring);
/** Added to `PANEL_TAB`; the hook is what the resting tab's ink reads. */
export const PANEL_TAB_ACTIVE = `panel-tab-active ${classString(
  sessionPanel.tabActive,
)}`;
export const PANEL_TAB_SELECT = classString(sessionPanel.tabSelect);
export const PANEL_NEW_ROWS = classString(sessionPanel.newRows);
export const PANEL_OVERLAY = classString(sessionPanel.overlay);
