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

/** Each page's inner edge either side of the gap: a hairline in the
 *  outline's colour, as the panel's outline runs at the window's edges. */
export const GAP_EDGES =
  "[box-shadow:-1px_0_0_var(--tab-edge),1px_0_0_var(--tab-edge)]";

/**
 * The inner corners of the two pages, at the top and bottom of the gap: the
 * workspace's own corner (`--pane-r`, WORKSPACE_SHELL), painted the way it
 * paints its top ones. Each corner is a square that size just outside the
 * gap, showing only what the rounding takes away (`--pane-corner-*`):
 * `::after` paints that in the chrome, and `::before` under it the same shape
 * 1px smaller and further in, in the outline's colour, which leaves the
 * outline along the curve. The straight lines either side are the page's
 * own (GAP_EDGES, the workspace outline). The right page's top-left square
 * is `--split-tl`: in a split it is 0 while the right strip's first tab is
 * the open one, so that tab's side carries straight down into the page's
 * edge. Placed inside the gap's box from the row's bottom line down.
 */
export const GAP_CORNERS =
  "pointer-events-none absolute -inset-x-(--pane-r) hidden h-(--pane-r) new-layout:block [--pane-r-in:calc(var(--pane-r)-1px)] " +
  "before:absolute before:inset-0 before:bg-[var(--tab-edge)] before:content-[''] " +
  "after:absolute after:inset-0 after:bg-[var(--sidebar-bg)] after:content-['']";
export const GAP_CORNERS_TOP =
  "top-0 [--split-tl-in:max(0px,var(--split-tl)-1px)] " +
  "before:[mask:var(--pane-corner-tr)_left_0_top_1px/var(--pane-r-in)_var(--pane-r-in)_no-repeat,var(--pane-corner-tl)_right_0_top_1px/var(--split-tl-in)_var(--split-tl-in)_no-repeat] " +
  "after:[mask:var(--pane-corner-tr)_left_top/var(--pane-r)_var(--pane-r)_no-repeat,var(--pane-corner-tl)_right_top/var(--split-tl)_var(--split-tl)_no-repeat]";
export const GAP_CORNERS_BOTTOM =
  "bottom-0 " +
  "before:[mask:var(--pane-corner-br)_left_0_bottom_1px/var(--pane-r-in)_var(--pane-r-in)_no-repeat,var(--pane-corner-bl)_right_0_bottom_1px/var(--pane-r-in)_var(--pane-r-in)_no-repeat] " +
  "after:[mask:var(--pane-corner-br)_left_bottom/var(--pane-r)_var(--pane-r)_no-repeat,var(--pane-corner-bl)_right_bottom/var(--pane-r)_var(--pane-r)_no-repeat]";

/**
 * The gap between the conversation and the side panel (PanelGap): a column
 * of its own before the panel, the whole height of the workspace, in the
 * chrome. The window row runs across its top, so only the part under the
 * row's bottom line (PANEL_GAP_EDGE) carries the pages' edges and corners.
 * Only in the new layout, and only while the panel is a column: from 920px
 * down it floats over the conversation (PANEL_SHELL) and there is no gap.
 * Above the panel's own layers, as the split's gap is above its columns,
 * so its corners can round both pages.
 */
export const PANEL_GAP =
  "pointer-events-none relative z-shell-overlay hidden w-1 shrink-0 bg-sidebar new-layout:min-[921px]:block";

/** The pages' edges along PANEL_GAP, from the row's bottom line down. The
 *  side panel's top-left corner is `--panel-side-tl`, which PanelGap sets on
 *  the workspace panel: 0 while the panel's first tab is the open one, so
 *  that tab's side carries straight down into the panel's edge, as a split's
 *  right page does under its strip. */
export const PANEL_GAP_EDGE =
  "absolute inset-x-0 top-[calc(var(--desktop-header-h)-1px)] bottom-0 [--split-tl:var(--panel-side-tl,var(--pane-r))] " +
  GAP_EDGES;
