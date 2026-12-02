import * as stylex from "@stylexjs/stylex";

/** Lengths only the Roadmap page measures (components/Roadmap.tsx and
 *  components/roadmap/). */
export const roadmapGeometry = stylex.defineConsts({
  /** The plan's columns: three side by side, stacking once each would be
   *  narrower than a card reads. */
  boardColumns: "repeat(auto-fit, minmax(220px, 1fr))",
  /** An initiative or idea open beside its list. */
  detailWidth: "min(480px, 46%)",
  /** The detail's scroll end, clear of a phone's home indicator. */
  detailEndPad: "max(24px, env(safe-area-inset-bottom))",
  /** A property's label column in the detail. */
  propertyLabel: "88px",
  /** The empty state's sentence, kept to a readable measure. */
  emptyWidth: "400px",
});
