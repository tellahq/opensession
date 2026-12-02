import * as React from "react";
import * as stylex from "@stylexjs/stylex";
import { Button, type ButtonProps } from "./button";
import { controlHeight, media, radius, space, stroke } from "./tokens.stylex";

/**
 * Split button: one labelled action and a glyph shortcut beside it, joined
 * into one pill (the header's Share, with Copy link on its end). Each half
 * is a whole `Button`, so variant, size, hover, focus and the phone's 44px
 * target come from the primitive; this only joins them.
 *
 * The halves overlap by a hairline so their two edges draw one seam, and
 * the half under the pointer or keyboard comes to the front so its firmer
 * edge shows whole. Neither half takes the press scale: one half shrinking
 * alone would open a gap in the pill.
 *
 * Use it only when the two halves do two different things. A single action
 * with a menu is a `caret`.
 */

const styles = stylex.create({
  group: {
    display: "inline-flex",
    flexShrink: 0,
    alignItems: "stretch",
  },
  half: {
    zIndex: { default: null, ":hover": 1, ":focus-visible": 2 },
  },
  // A pill's corners are true circles: a squircle at 50% is a lobed blob.
  main: {
    borderRadius: `${radius.pill} 0 0 ${radius.pill}`,
    ["cornerShape"]: null,
  },
  // Wider than a square icon button: in a 32px square the glyph crowded
  // both the seam and the curve. The round end eats into the air on the
  // right, so that side gets a little more. Phones keep the 44px target.
  end: {
    width: "auto",
    minWidth: { default: null, [media.phone]: controlHeight.touch },
    paddingInlineStart: space.s10,
    paddingInlineEnd: space.s12,
    marginInlineStart: `calc(-1 * ${stroke.hairline})`,
    borderRadius: `0 ${radius.pill} ${radius.pill} 0`,
    ["cornerShape"]: null,
  },
});

/** The pair. Its ref is the anchor for a popup that belongs to both halves. */
export const SplitButton = React.forwardRef<
  HTMLDivElement,
  {
    children: React.ReactNode;
    /** Names the pair for assistive tech, e.g. "Share". */
    "aria-label": string;
  }
>(function SplitButton({ children, "aria-label": label }, ref) {
  return (
    <div
      ref={ref}
      role="group"
      aria-label={label}
      {...stylex.props(styles.group)}
    >
      {children}
    </div>
  );
});

/** The labelled half. Works as a Base UI trigger's `render` element. */
export const SplitButtonMain = React.forwardRef<
  HTMLButtonElement,
  Omit<ButtonProps, "skin" | "press">
>(function SplitButtonMain(props, ref) {
  return (
    <Button
      ref={ref}
      {...props}
      press={false}
      skin={[styles.half, styles.main]}
    />
  );
});

/** The glyph half: pass `icon` and an `aria-label`, no children. */
export const SplitButtonEnd = React.forwardRef<
  HTMLButtonElement,
  Omit<ButtonProps, "skin" | "press" | "children">
>(function SplitButtonEnd(props, ref) {
  return (
    <Button
      ref={ref}
      {...props}
      press={false}
      skin={[styles.half, styles.end]}
    />
  );
});
