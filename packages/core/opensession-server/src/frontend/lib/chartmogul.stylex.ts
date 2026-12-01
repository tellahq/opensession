import * as stylex from "@stylexjs/stylex";

/** Where the ChartMogul page's six stat tiles fit on one row: Tailwind's
 *  `xl` (80rem). The narrower steps are `pageMedia` (lib/pages.stylex.ts). */
export const chartmogulMedia = stylex.defineConsts({
  xl: "@media (width >= 80rem)",
});

/** The ChartMogul page's own widths (components/ChartMogul.tsx). */
export const chartmogulScale = stylex.defineConsts({
  /** The setup form and its error, under the empty state's copy. */
  connectWidth: "440px",
  /** The Ask bar's column: narrower than the dashboard's. */
  askWidth: "800px",
  /** A breakdown row's amount, so the amounts line up down the card. */
  amountColumn: "96px",
  /** The Ask bar's foot on a phone: 0.75rem, or the home indicator's inset. */
  askPadBottomPhone: "max(0.75rem, env(safe-area-inset-bottom))",
  /** The frost layer sits under the composer, inside its own stack. */
  frostLayer: "-1",
});
