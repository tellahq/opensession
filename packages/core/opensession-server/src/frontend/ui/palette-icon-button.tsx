import * as React from "react";
import * as stylex from "@stylexjs/stylex";
import { focusStyles } from "./focus-styles";
import { sx } from "./sx";
import {
  color,
  controlHeight,
  media,
  motion,
  opacity,
  radius,
  space,
  text,
} from "./tokens.stylex";

/** The accent at a tint step, over whatever surface is behind the wash. */
const tint = (pct: number) =>
  `color-mix(in oklab, ${color.accent} ${pct}%, transparent)`;

const styles = stylex.create({
  // A 40px pointer target around a 20-22px glyph, painting a 32px wash. The
  // wash is a pseudo-element inset by 4px rather than the button box: filling
  // all 40px read as a slab twice the size of the glyph, and the button has
  // to keep its target on every viewport. The wash sits under the glyph
  // through `isolation`, so the children need no lifting.
  button: {
    position: "relative",
    isolation: "isolate",
    display: "inline-flex",
    flexShrink: 0,
    width: space.s40,
    height: space.s40,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: radius.pill,
    fontSize: text.itemTitle,
    color: {
      default: color.dim,
      ":hover": { default: null, [media.hover]: color.fg },
    },
    cursor: { default: "pointer", ":disabled": "default" },
    opacity: { default: null, ":disabled": opacity.disabled },
    transitionProperty: "color",
    transitionDuration: motion.micro,
    transitionTimingFunction: motion.ease,
    "::before": {
      content: "''",
      position: "absolute",
      inset: space.s4,
      zIndex: -1,
      borderRadius: radius.pill,
      backgroundColor: {
        default: null,
        ":hover": { default: null, [media.hover]: color.hover },
      },
      transitionProperty: "background-color",
      transitionDuration: motion.micro,
      transitionTimingFunction: motion.ease,
    },
  },
  /** A glance rather than a control (the usage ring beside the model pill):
   *  28px, 36px on a phone, with the wash 2px in. */
  small: {
    alignSelf: "center",
    width: { default: controlHeight.sm, [media.phone]: controlHeight.lg },
    height: { default: controlHeight.sm, [media.phone]: controlHeight.lg },
    "::before": { inset: space.s2 },
  },
  /** A bar of 44px touch targets on a phone (the new-session footer), as
   *  `sendDisc.touch` is for the disc beside it. */
  touch: {
    width: { default: space.s40, [media.phone]: controlHeight.touch },
    height: { default: space.s40, [media.phone]: controlHeight.touch },
  },
  /** On: the glyph lights up with an accent wash, a filled chip rather than
   *  an outline, which read as a validation ring. */
  on: {
    color: {
      default: color.accent,
      ":hover": { default: null, [media.hover]: color.accent },
    },
    "::before": {
      backgroundColor: {
        default: tint(16),
        ":hover": { default: tint(16), [media.hover]: tint(22) },
      },
    },
  },
});

export type PaletteIconButtonProps =
  React.ComponentPropsWithoutRef<"button"> & {
    size?: "md" | "sm";
    /** 44px on a phone, for a row of touch targets. */
    touch?: boolean;
    /** A toggle or a menu whose options are set away from their defaults. */
    on?: boolean;
    /** Put the same optics on another element (a press-on-touchend button). */
    render?: React.ReactElement<React.ComponentPropsWithRef<"button">>;
  };

/**
 * The quiet icon button of the composer toolbar and the new-session footer:
 * a circle, like the send disc beside it, with a wash proportional to its
 * glyph (see the note on `button`). `src/frontend/AGENTS.md` cites it as the
 * example of a proportional hover wash. A caller's `className` lands last,
 * for placement and a glyph size.
 */
export const PaletteIconButton = React.forwardRef<
  HTMLButtonElement,
  PaletteIconButtonProps
>(function PaletteIconButton(
  { size = "md", touch, on, render, className, type = "button", ...props },
  ref,
) {
  const optics = sx(
    [
      styles.button,
      size === "sm" && styles.small,
      touch && styles.touch,
      on && styles.on,
      focusStyles.ring,
    ],
    className,
  );
  if (render)
    return React.cloneElement(render, { type, ...props, ref, ...optics });
  return <button ref={ref} type={type} {...props} {...optics} />;
});

/** The same optics as a class string, for a control that must stay a plain
 *  element (`paletteIconBtn` in lib/palette-classes). */
export function paletteIconButtonClass(on = false) {
  return (
    stylex.props(styles.button, on && styles.on, focusStyles.ring).className ??
    ""
  );
}
