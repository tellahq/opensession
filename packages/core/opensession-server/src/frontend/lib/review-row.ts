import * as stylex from "@stylexjs/stylex";
import {
  color,
  controlHeight,
  corner,
  media,
  motion,
  radius,
  space,
} from "../ui/tokens.stylex";

/**
 * `ListRow`'s plain look, for the review rows that reshape it (a file's
 * header toggle, a resolved-comments row, a page comment's link). Render the
 * row as `<ListRow variant="bare">` with `reviewRow.row`, the caller's own
 * changes after it and `focusStyles.ringInset`, all in one `stylex.props`
 * call, so a changed property replaces the row's rather than racing it.
 */
export const reviewRow = stylex.create({
  row: {
    display: "flex",
    width: "100%",
    minWidth: 0,
    alignItems: "flex-start",
    gap: space.s10,
    textAlign: "left",
    minHeight: { default: null, [media.phone]: controlHeight.touch },
    borderRadius: radius.md,
    ["cornerShape"]: corner.squircle,
    paddingInline: space.s8,
    paddingBlock: space.s6,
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
  center: { alignItems: "center" },
});
