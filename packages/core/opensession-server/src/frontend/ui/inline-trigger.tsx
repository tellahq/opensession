import * as React from "react";
import * as stylex from "@stylexjs/stylex";
import { focusStyles } from "./focus-styles";
import { sx, type Styles } from "./sx";
import { color, geometry, radius, space } from "./tokens.stylex";

const styles = stylex.create({
  // Words inside a line that open more about themselves: no box, no padding,
  // no height of its own, so the line does not move when they become a
  // control. The type and ink are the line's.
  trigger: {
    display: "inline-flex",
    alignItems: "center",
    gap: space.s6,
    margin: space.s0,
    padding: space.s0,
    borderWidth: 0,
    borderRadius: radius.sm,
    backgroundColor: color.transparent,
    font: "inherit",
    color: "inherit",
    cursor: "default",
    fontVariantNumeric: "tabular-nums",
  },
  /** A dotted underline under each word: there is more here on hover. */
  hinted: {
    textDecorationLine: "underline",
    textDecorationStyle: "dotted",
    textUnderlineOffset: geometry.underlineOffset,
  },
});

export type InlineTriggerProps = React.ComponentPropsWithoutRef<"button"> & {
  /** Dot-underline the words, for a trigger that opens on hover. */
  hinted?: boolean;
  /** Placement only (margin, flex). */
  xstyle?: Styles;
  /** Layout and type from the line it sits in (gap, text size); not a
   *  restyle of the trigger itself. */
  className?: string;
};

/**
 * A run of text in a line that opens a popover or hover card: a "+9 −3"
 * diffstat, a count. Render a trigger as it (`render={<InlineTrigger />}`)
 * rather than restyling the trigger, so the button reset, focus ring and the
 * hover hint are the same wherever text is the control. A Button is the wrong
 * fit here: it brings its own height (44px on a phone), padding and pill.
 */
export const InlineTrigger = React.forwardRef<
  HTMLButtonElement,
  InlineTriggerProps
>(function InlineTrigger({ hinted = false, xstyle, className, ...props }, ref) {
  return (
    <button
      ref={ref}
      type="button"
      {...props}
      {...sx(
        [styles.trigger, focusStyles.ring, hinted && styles.hinted, xstyle],
        className,
      )}
    />
  );
});
