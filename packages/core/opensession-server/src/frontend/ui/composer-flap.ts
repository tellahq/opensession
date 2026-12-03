import * as stylex from "@stylexjs/stylex";
import {
  color,
  corner,
  geometry,
  media,
  radius,
  space,
  stroke,
} from "./tokens.stylex";

/**
 * A flap that folds out from behind the composer: the queue, the run status,
 * builds and local folders. A dimmer panel flush with the composer's edges,
 * rounded on top, its foot tucked under the box. The negative bottom margin
 * does the tucking: the composer is a later positioned sibling, so it paints
 * over the seam. The bottom padding is that tuck plus the top padding, so
 * what shows is inset evenly.
 *
 * The edge is the composer's own, its border at 35%, so the two layers keep
 * one line. There is no bottom border: the composer's hairline continues it.
 *
 * Stacked in the composer's flap column (`data-composer-flaps`), each flap
 * under another squares its top, so a stack of them reads as one panel.
 */
const STACKED = ":where([data-composer-flaps] > :not(:first-child))";

export const composerFlap = stylex.create({
  flap: {
    position: "relative",
    display: "flex",
    flexDirection: "column",
    gap: space.s8,
    marginBottom: `calc(-1 * ${space.s14})`,
    borderTopLeftRadius: { default: radius.composer, [STACKED]: 0 },
    borderTopRightRadius: { default: radius.composer, [STACKED]: 0 },
    ["cornerShape"]: corner.squircle,
    borderWidth: geometry.hairline,
    borderBottomWidth: 0,
    borderStyle: "solid",
    borderBottomStyle: "none",
    borderColor: color.composerLine,
    backgroundColor: color.composerFlap,
    paddingInline: space.s14,
    paddingTop: space.s10,
    paddingBottom: space.s24,
  },
  /**
   * A flap row's toggle: a quiet sm Button holding the row's glyph, title
   * and chevron, so its hover plate wraps all three. It hangs past its own
   * padding and border so the glyph keeps the flap's edge, and the
   * negative block margins keep its touch target from growing the row.
   */
  toggle: {
    minWidth: 0,
    flexShrink: 1,
    marginInlineStart: `calc(-1 * (${space.s8} + ${stroke.hairline}))`,
    marginBlock: {
      default: `calc(-1 * ${space.s6})`,
      [media.phone]: `calc(-1 * ${space.s12})`,
    },
  },
  /**
   * A flap row's title inside its toggle Button, cut off with an ellipsis.
   * The Button centres a plain string on its cap band (`text-box`), but a
   * truncating span is an element child and skips that, so the title sat a
   * pixel above the glyph and status beside it. This trims it the same way.
   * The clip is horizontal only: the trimmed box ends at the baseline, and
   * clipping both axes would cut the descenders off.
   */
  toggleLabel: {
    minWidth: 0,
    overflowX: "clip",
    overflowY: "visible",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
    textBox: "trim-both cap alphabetic",
  },
});
