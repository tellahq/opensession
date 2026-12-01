import * as stylex from "@stylexjs/stylex";

/** The side panel's gap (PanelGap, lib/pane-gap-classes.ts). */
export const panelGapScale = stylex.defineConsts({
  /** The side panel's top-left corner, as the gap's top corners read it
   *  (`--split-tl`): `--panel-side-tl`, which PanelGap sets on the
   *  workspace panel, or the pane's own corner. */
  sideTopLeft: "var(--panel-side-tl, var(--pane-r))",
});
