import * as stylex from "@stylexjs/stylex";
import { color } from "./tokens.stylex";

/** Weighted like an element-qualified rule, so it holds over a glyph's own
 *  single-class colour (a dimmed check). */
const SVG = ":is(svg)";

/**
 * A sheet action row's glyph (`SheetItem`, ui/sheet): it keeps its size and
 * sits a step behind the label, red on a destructive row. `SheetItem` hands
 * it to the icons in it (`IconStyle`); a row's own hand-drawn `<svg>` spreads
 * it.
 */
export const sheetGlyph = stylex.create({
  default: {
    flexShrink: { default: null, [SVG]: 0 },
    color: { default: null, [SVG]: color.faint },
  },
  danger: {
    flexShrink: { default: null, [SVG]: 0 },
    color: { default: null, [SVG]: color.red },
  },
});
