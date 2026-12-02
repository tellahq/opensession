import * as stylex from "@stylexjs/stylex";

/** Share (components/ShareWorkspace.tsx): the header's popover is 340px
 *  wide and the ⋯ menu's dialog 400px, neither past the window's 12px
 *  margins. */
export const shareScale = stylex.defineConsts({
  popoverWidth: "min(340px, calc(100vw - 24px))",
  dialogWidth: "min(400px, calc(100vw - 24px))",
});
