import * as stylex from "@stylexjs/stylex";

/** The MCP analytics page's own widths (components/McpAnalytics.tsx). */
export const mcpAnalyticsScale = stylex.defineConsts({
  /** The setup form and its error, under the empty state's copy. */
  connectWidth: "440px",
  /** The Ask bar's column: narrower than the dashboard's. */
  askWidth: "800px",
  /** The journey chart keeps its columns readable on a phone by scrolling
   *  sideways rather than squeezing six columns into 390px. */
  journeyMinWidth: "680px",
  /** A table chart's narrowest column, before it scrolls sideways. */
  tableCell: "64px",
  /** A tool row's figures, so they line up down the card. */
  figureColumn: "72px",
  /** The Ask bar's foot on a phone: 0.75rem, or the home indicator's inset. */
  askPadBottomPhone: "max(0.75rem, env(safe-area-inset-bottom))",
  /** The frost layer sits under the composer, inside its own stack. */
  frostLayer: "-1",
});
