import * as React from "react";
import * as stylex from "@stylexjs/stylex";
import { focusStyles } from "./focus-styles";
import { pageRowStyles } from "./page-row-styles";
import { sx, type Styles } from "./sx";
import {
  color,
  controlHeight,
  corner,
  leading,
  media,
  motion,
  radius,
  space,
} from "./tokens.stylex";

const styles = stylex.create({
  row: {
    display: "flex",
    width: "100%",
    minWidth: 0,
    alignItems: "flex-start",
    gap: space.s10,
    textAlign: "left",
    minHeight: { default: null, [media.phone]: controlHeight.touch },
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
  // The <button>'s own line (its UA font's `normal`), as a step a surface can
  // retune: Settings sets it to body leading. Not on `listRowClass`, whose
  // link rows inherit their line, nor on `bare`, whose caller owns the look.
  buttonLine: { lineHeight: leading.normal },
  start: { alignItems: "flex-start" },
  // A one-line row (an avatar or a glyph beside a single line of text)
  // centres its parts instead of hanging them from the top.
  center: { alignItems: "center" },
  plain: {
    borderRadius: radius.sm,
    paddingInline: space.s8,
    paddingBlock: space.s6,
  },
  // A card row stands on its own fill; under the pointer the wash replaces
  // it, as on a plain row.
  card: {
    borderRadius: radius.card,
    backgroundColor: {
      default: color.panel,
      ":hover": { default: color.panel, [media.hover]: color.hover },
    },
    paddingInline: space.s12,
    paddingBlock: space.s8,
  },
  // A step in running work (a transcript's tool, thinking and work rows): a
  // 26px line, 4px in from the glyph slot's edge. Steps stack by the dozen,
  // so a phone keeps the line's own height and a caller that stands alone
  // (a work fold's heading) asks for the touch target itself.
  step: {
    gap: space.s8,
    borderRadius: radius.control,
    paddingInline: space.s4,
    paddingBlock: space.s2,
    minHeight: null,
  },
});

type ListRowVariant = "plain" | "card" | "step";

/**
 * A whole list row that is one action: a thread, a comment, a file. Full
 * width, left aligned, any layout inside; the focus ring and hover wash are
 * the row's, and it is a 44px target on a phone. `Button` is for a labelled
 * control, this is for a row of content you open.
 *
 * `variant="card"` is the same row standing on its own fill, for a row that
 * sits in running text rather than in a list (a thread card in a transcript).
 *
 * `variant="step"` is the dense row a transcript's work is made of: one
 * line, a glyph slot (`size-step-glyph`) and its text, that opens the step's
 * detail under it.
 *
 * `variant="page"` is a row of a page's list (ui/page-row-styles): its text on
 * the title's edge, an inset hairline over it, its wash running past both.
 *
 * `align="center"` is for a one-line row, whose leading mark and trailing
 * meta centre on the line rather than hang from the top of a wrapped title.
 *
 * `aria-current` marks the row that is open, in the selected fill the file
 * trees use, so a list and a tree of the same files agree on it.
 *
 * `variant="bare"` is a row whose whole look is a feature's own StyleX row
 * family, passed as `className` (the sidebar's `sidebarRow`, `sidebarHeader`
 * and swipe actions, the inbox and archive rows). The row keeps its
 * semantics here and its look there, in one place, rather than in a raw
 * `<button>` beside every call.
 */
/** The row's look, for a row that has to be a link rather than a button. */
export function listRowClass(
  variant: ListRowVariant = "plain",
  align: "start" | "center" = "start",
) {
  return (
    stylex.props(
      styles.row,
      align === "center" && styles.center,
      styles[variant],
      focusStyles.ringInset,
    ).className ?? ""
  );
}

export function ListRow({
  className,
  xstyle,
  variant = "plain",
  align = "start",
  type = "button",
  ...props
}: React.ComponentProps<"button"> & {
  variant?: ListRowVariant | "page" | "bare";
  align?: "start" | "center";
  /** StyleX merged last in the primitive's own stylex.props call, so it wins
   *  by argument order. Never pass StyleX through `className`. */
  xstyle?: Styles;
}) {
  return (
    <button
      type={type}
      {...(variant === "bare"
        ? sx(xstyle, className)
        : sx(
            [
              styles.buttonLine,
              styles.row,
              variant === "page"
                ? [pageRowStyles.row, pageRowStyles.lit]
                : styles[variant],
              align === "center" ? styles.center : styles.start,
              focusStyles.ringInset,
              xstyle,
            ],
            className,
          ))}
      {...props}
    />
  );
}
