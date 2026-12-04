/**
 * The new layout's gaps between two pages of the workspace panel: a split's
 * two columns (SessionSplit) and the conversation beside the side panel
 * (PanelGap). Each is a strip of window chrome, so the panel reads as
 * separate pages set on the window, as it does at the window's edges.
 *
 * Where the chrome is a flat colour the gap paints it. Where it is
 * see-through (the desktop shell's window material) or a gradient (Glass),
 * no flat colour matches, so the panel cuts the gap and the pages' inner
 * corners out of its own mask (WORKSPACE_SHELL) from the box useShellHole
 * measures. What the gap paints there is cut away with it.
 */
import * as stylex from "@stylexjs/stylex";
import { appBodyMarker } from "../ui/markers.stylex";
import { color, layer, media, motion, space } from "../ui/tokens.stylex";
import { workspaceMedia } from "./workspace.stylex";
import { paneScale, splitScale } from "./shell.stylex";
import { panelGapScale } from "./pane-gap.stylex";

/** The side panel's edge is being dragged (useSidePanel sets the class on
 *  <body>, which React never renders). */
const RESIZING = ":is(body.resizing-panel *)";
/** The sidebar's edge is being dragged over the desktop shell's material. */
const SIDEBAR_DRAG_BACKDROP =
  ":is(html.material-backdrop body.resizing-sidebar [data-new-layout] *)";
/** `value` under the pointer and for the whole drag, `rest` otherwise. */
const lit = <T>(rest: T, value: T) => ({
  default: rest,
  ":hover": { default: null, [media.hover]: value },
  [RESIZING]: value,
});

export const paneGapStyles = stylex.create({
  /**
   * The inner corners of the two pages, at the top and bottom of the gap:
   * the workspace's own corner (`--pane-r`, WORKSPACE_SHELL), painted the
   * way it paints its top ones. Each corner is a square that size just
   * outside the gap, showing only what the rounding takes away
   * (`--pane-corner-*`): `::after` paints that in the chrome, and `::before`
   * under it the same shape 1px smaller and further in, in the outline's
   * colour, which leaves the outline along the curve. The straight lines
   * either side are the page's own (the gap's edges, the workspace
   * outline). The right page's top-left square is `--split-tl`: in a split
   * it is 0 while the right strip's first tab is the open one, so that
   * tab's side carries straight down into the page's edge. Placed inside
   * the gap's box from the row's bottom line down. Only in the new layout.
   */
  corners: {
    pointerEvents: "none",
    position: "absolute",
    insetInline: `calc(-1 * ${paneScale.radius})`,
    display: {
      default: "none",
      [stylex.when.ancestor(":is([data-new-layout])", appBodyMarker)]: "block",
    },
    height: paneScale.radius,
    "--pane-r-in": splitScale.cornerInner,
    "::before": {
      content: '""',
      position: "absolute",
      inset: 0,
      backgroundColor: "var(--tab-edge)",
    },
    "::after": {
      content: '""',
      position: "absolute",
      inset: 0,
      backgroundColor: color.sidebar,
    },
  },
  cornersTop: {
    top: 0,
    "--split-tl-in": splitScale.cornerInnerTl,
    "::before": { mask: splitScale.cornerTopOutline },
    "::after": { mask: splitScale.cornerTopChrome },
  },
  cornersBottom: {
    bottom: 0,
    "::before": { mask: splitScale.cornerBottomOutline },
    "::after": { mask: splitScale.cornerBottomChrome },
  },
  /**
   * The gap between the conversation and the side panel (PanelGap): a
   * column of its own before the panel, the whole height of the workspace,
   * in the chrome. The window row runs across its top, so only the part
   * under the row's bottom line (`panelGapEdge`) carries the pages' edges
   * and corners. Only in the new layout, and only while the panel is a
   * column: from 920px down it floats over the conversation (PANEL_SHELL)
   * and there is no gap. Above the panel's own layers, as the split's gap
   * is above its columns, so its corners can round both pages.
   */
  panelGap: {
    pointerEvents: "none",
    position: "relative",
    zIndex: layer.shellOverlay,
    display: {
      default: "none",
      [workspaceMedia.paneWide]: {
        default: "none",
        [stylex.when.ancestor(":is([data-new-layout])", appBodyMarker)]:
          "block",
      },
    },
    width: space.s4,
    flexShrink: 0,
    // While the sidebar is dragged over the macOS material the panel's cut
    // is off (app-shell-classes `SIDEBAR_DRAG_BACKDROP`), so the gap clears
    // its own paint and the material still shows through it.
    backgroundColor: {
      default: color.sidebar,
      [SIDEBAR_DRAG_BACKDROP]: color.transparent,
    },
  },
  /** The pages' edges along the panel's gap, a hairline in the outline's
   *  colour each side, from the row's bottom line down. The side panel's
   *  top-left corner is `--panel-side-tl`, which PanelGap sets on the
   *  workspace panel: 0 while the panel's first tab is the open one, so
   *  that tab's side carries straight down into the panel's edge, as a
   *  split's right page does under its strip. */
  panelGapEdge: {
    position: "absolute",
    insetInline: 0,
    top: paneScale.rowLine,
    bottom: 0,
    "--split-tl": panelGapScale.sideTopLeft,
    boxShadow: splitScale.edges,
  },
  /**
   * The side panel's drag handle in the new layout: the gap itself, as a
   * split is dragged by its divider. The grab strip spills 4px over both
   * pages, so the middle of the gap is the middle of what takes the press,
   * and it runs the whole height of the workspace. From the row's bottom
   * line down a line lights in the accent down the gap's middle under the
   * pointer, and stays lit for the whole drag wherever the pointer goes.
   * Where the gap is cut out of the panel (see-through chrome) the cut
   * leaves that line standing (`--panel-hole-line`, WORKSPACE_SHELL).
   */
  panelGapHandle: {
    pointerEvents: "auto",
    position: "absolute",
    insetBlock: 0,
    insetInline: `calc(-1 * ${space.s4})`,
    cursor: "col-resize",
    touchAction: "none",
    "::after": {
      content: '""',
      position: "absolute",
      top: paneScale.rowLine,
      bottom: 0,
      left: panelGapScale.handleLineCenter,
      width: panelGapScale.handleLine,
      backgroundColor: lit(color.transparent, color.accent),
      // Lights at once and fades out. Where the gap is cut out, the cut
      // opens for the line in the same frame, and a fade in showed the
      // gap's own fill there first: a white flash before the accent.
      transitionProperty: lit("background-color", "none"),
      transitionDuration: motion.micro,
      transitionTimingFunction: motion.ease,
    },
  },
});
