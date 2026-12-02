import * as stylex from "@stylexjs/stylex";

/** Geometry only Library's home measures (components/LibraryHome.tsx). */
export const libraryHomeScale = stylex.defineConsts({
  /** The home spans the panel up to this width, so a wide window fills
   *  with three cards across and never stretches to four. */
  maxWidth: "1680px",
  /** Cards flow into as many columns as fit at this width: three on a wide
   *  window, two on a narrower one, one on a phone. */
  cards: "repeat(auto-fit, minmax(min(100%, 400px), 1fr))",
  /** The two charts sit side by side until each would drop under this. */
  charts: "repeat(auto-fit, minmax(min(100%, 440px), 1fr))",
  /** The four figures across the top; two by two on a phone. */
  figures: "repeat(4, minmax(0, 1fr))",
  figuresPhone: "repeat(2, minmax(0, 1fr))",
});
