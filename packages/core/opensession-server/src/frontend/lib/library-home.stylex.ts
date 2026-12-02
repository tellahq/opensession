import * as stylex from "@stylexjs/stylex";

/** Geometry only Library's home measures (components/LibraryHome.tsx). */
export const libraryHomeScale = stylex.defineConsts({
  /** Two cards side by side on desktop, one column on a phone. */
  columns: "repeat(2, minmax(0, 1fr))",
  column: "minmax(0, 1fr)",
  /** Shortcut tiles: as many as fit, none narrower than a page name. */
  shortcuts: "repeat(auto-fill, minmax(168px, 1fr))",
  shortcutsPhone: "repeat(2, minmax(0, 1fr))",
  /** The four figures across the top. */
  stats: "repeat(4, minmax(0, 1fr))",
  /** The widest the dashboard grows, so a big window does not stretch a
   *  card's rows into lines too long to read across. */
  maxWidth: "1280px",
});
