import * as React from "react";
import * as stylex from "@stylexjs/stylex";
import { focusStyles } from "./focus-styles";
import { sx } from "./sx";
import {
  color,
  leading,
  media,
  motion,
  radius,
  space,
  text,
  weight,
} from "./tokens.stylex";

/**
 * One reaction under a message: the emoji, how many, and whether you are one
 * of them. Pressing it adds or takes back yours.
 *
 * Smaller than a Button on purpose: a row of these sits under a message as
 * a footnote, not as actions. It is 24px on a pointer and 32px on a phone,
 * and the `::before` grows the phone target to 44px tall without moving the
 * row. Yours wears the accent, like Slack, so "I already reacted" reads at a
 * glance.
 */
export function ReactionChip({
  glyph,
  count,
  mine = false,
  className,
  type = "button",
  ...props
}: Omit<React.ComponentPropsWithoutRef<"button">, "children"> & {
  /** The emoji, or an image for a custom one. */
  glyph: React.ReactNode;
  count: number;
  mine?: boolean;
}) {
  return (
    <button
      type={type}
      aria-pressed={mine}
      {...props}
      {...sx(
        [styles.chip, mine ? styles.mine : styles.other, focusStyles.ring],
        className,
      )}
    >
      <span aria-hidden="true" {...stylex.props(styles.glyph)}>
        {glyph}
      </span>
      <span aria-hidden="true">{count}</span>
    </button>
  );
}

const styles = stylex.create({
  chip: {
    position: "relative",
    display: "inline-flex",
    flexShrink: 0,
    alignItems: "center",
    gap: space.s4,
    height: { default: space.s24, [media.phone]: space.s32 },
    paddingInline: space.s8,
    borderStyle: "solid",
    borderWidth: 1,
    borderRadius: radius.pill,
    fontSize: text.label,
    fontWeight: weight.medium,
    fontVariantNumeric: "tabular-nums",
    lineHeight: leading.none,
    cursor: { default: "pointer", ":disabled": "default" },
    transitionProperty: "background-color, border-color, color",
    transitionDuration: motion.micro,
    transitionTimingFunction: motion.ease,
    "::before": {
      content: "''",
      position: "absolute",
      insetInline: 0,
      insetBlock: { default: 0, [media.phone]: `calc(-1 * ${space.s6})` },
    },
  },
  glyph: { display: "inline-flex", alignItems: "center" },
  other: {
    backgroundColor: color.hover,
    borderColor: {
      default: color.transparent,
      ":enabled:hover": { default: null, [media.hover]: color.lineStrong },
    },
    color: color.dim,
  },
  mine: {
    backgroundColor: color.accentSoft,
    borderColor: color.accent,
    color: color.accentInk,
  },
});
