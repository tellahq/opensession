import * as stylex from "@stylexjs/stylex";

/** Geometry only Library's home measures (components/LibraryHome.tsx). */
export const libraryHomeScale = stylex.defineConsts({
  /** Two sections side by side on desktop, one column on a phone. */
  columns: "repeat(2, minmax(0, 1fr))",
  column: "minmax(0, 1fr)",
  /** The four figures across the top; two by two on a phone. */
  figures: "repeat(4, minmax(0, 1fr))",
  figuresPhone: "repeat(2, minmax(0, 1fr))",
  /** One line of a row: what a row's text is clipped to, so a quiet word
   *  that does not fit whole wraps out of sight instead of showing cut. */
  line: "1lh",
  /** The widest the home grows, so a big window does not stretch a
   *  section's rows into lines too long to read across. */
  maxWidth: "1120px",
});
