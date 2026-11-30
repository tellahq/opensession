import type * as React from "react";
import * as stylex from "@stylexjs/stylex";
import { IconX } from "../components/icons";
import { focusStyles } from "./focus-styles";
import { motion, opacity, radius, space } from "./tokens.stylex";

const styles = stylex.create({
  remove: {
    position: "relative",
    display: "flex",
    flexShrink: 0,
    width: space.s20,
    height: space.s20,
    alignItems: "center",
    justifyContent: "center",
    // Pulls the glyph's own whitespace in, so the chip's end padding reads
    // the same as its start.
    marginInlineEnd: `calc(-1 * ${space.s4})`,
    borderRadius: radius.pill,
    color: "currentColor",
    opacity: {
      default: opacity.glyphMuted,
      ":enabled:hover": 1,
      ":disabled": opacity.disabled,
    },
    cursor: { default: "pointer", ":disabled": "default" },
    scale: { default: null, ":enabled:active": motion.pressScale },
    transitionProperty: "opacity, scale",
    transitionDuration: motion.micro,
    transitionTimingFunction: motion.ease,
    // The target reaches 8px past the 20px box without growing the chip.
    "::before": {
      content: "''",
      position: "absolute",
      inset: `calc(-1 * ${space.s8})`,
    },
  },
});

/**
 * The ✕ at the end of an inline chip that detaches what the chip names. It
 * takes the chip's own ink, muted until reached for, so a tinted chip's ✕ is
 * in its tone without each chip spelling a colour out.
 */
export function ChipRemove({
  label,
  ...props
}: Omit<React.ComponentPropsWithoutRef<"button">, "className" | "style"> & {
  label?: string;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      {...props}
      {...stylex.props(styles.remove, focusStyles.ring)}
    >
      <IconX size={16} dense />
    </button>
  );
}
