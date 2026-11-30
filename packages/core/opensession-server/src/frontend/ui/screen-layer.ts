import * as stylex from "@stylexjs/stylex";
import { geometry, media, space } from "./tokens.stylex";

/**
 * A full-screen layer that is not a dialog's modal: it covers the window but
 * traps no focus, locks no scroll and leaves Escape to its owner, because
 * something outside it stays live (the media lightbox keeps the session's
 * input usable beside the picture). `Modal` and `ResponsiveDialog` are for
 * everything that should take the page over; this is for the rare layer that
 * must not. The caller names its stacking layer (`z-lightbox`) and owns its
 * focus and dismissal.
 *
 * On a phone it takes the dynamic viewport's height, so its bottom edge
 * follows the browser's collapsing toolbar instead of hiding under it.
 */
export const screenLayer = stylex.create({
  root: {
    position: "fixed",
    inset: space.s0,
    display: "flex",
    flexDirection: "column",
    height: { default: null, [media.phone]: geometry.fullHeight },
  },
});
