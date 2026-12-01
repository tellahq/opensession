/**
 * The dense step row a transcript's work is drawn on, as a whole look for
 * `ListRow variant="bare"`.
 *
 * `ListRow variant="step"` draws the same row, but a transcript row almost
 * always needs one more thing (a baseline instead of a top edge, a taller
 * phone target, a tighter gap), and a StyleX class string passed as
 * `className` beside the primitive's own classes would set the same property
 * twice, settled by stylesheet order. So the transcript composes the whole row
 * here, in one `stylex.props` call, with the caller's additions last.
 *
 * Keep `stepRowStyles.row` in step with `ui/list-row.tsx`'s `row` + `step`.
 */

import * as stylex from "@stylexjs/stylex";
import { focusStyles } from "../ui/focus-styles";
import type { Styles } from "../ui/sx";
import {
  color,
  corner,
  media,
  motion,
  radius,
  space,
} from "../ui/tokens.stylex";

export const stepRowStyles = stylex.create({
  row: {
    display: "flex",
    width: "100%",
    minWidth: 0,
    alignItems: "flex-start",
    gap: space.s8,
    textAlign: "left",
    borderRadius: radius.control,
    paddingInline: space.s4,
    paddingBlock: space.s2,
    ["cornerShape"]: corner.squircle,
    backgroundColor: {
      default: null,
      ":hover": { default: null, [media.hover]: color.hover },
      ":is([aria-current])": color.selected,
    },
    color: { default: null, ":is([aria-current])": color.fg },
    transitionProperty:
      "color, background-color, border-color, outline-color, text-decoration-color, fill, stroke",
    transitionDuration: motion.micro,
    transitionTimingFunction: motion.ease,
  },
  /** A one-line row centres its parts instead of hanging them from the top. */
  center: { alignItems: "center" },
});

/** The step row's props, with the caller's styles merged last. Spread onto
 *  `<ListRow variant="bare">`. */
export function stepRow(...extra: Styles[]) {
  return stylex.props(stepRowStyles.row, focusStyles.ringInset, ...extra);
}
