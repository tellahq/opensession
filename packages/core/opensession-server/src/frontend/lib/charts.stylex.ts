import * as stylex from "@stylexjs/stylex";

/** The dashboards' chart kit (components/viz/): a readout row's fixed line,
 *  a stat tile's figure, and a tooltip centred on the reading it raises. */
export const chartScale = stylex.defineConsts({
  /** One row of a chart's hover readout. */
  readoutLine: "18px",
  /** A stat tile's figure: the stat type's own line, pulled together. */
  statLine: "var(--type-stat-line)",
  statTracking: "-0.025em",
  /** Half the tooltip's own width back, to centre it on its x. */
  centerX: "-50% 0",
});
