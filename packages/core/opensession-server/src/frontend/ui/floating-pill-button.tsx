import * as React from "react";
import { floatingPill } from "./floating-pill";
import { sx } from "./sx";

/**
 * A pressable floating pill (`ui/floating-pill`): "Load all" at the head of a
 * transcript, "Scroll to the bottom" at its foot: a leading glyph and a
 * label. `glyphOnly` is the 32px circle for a glyph alone, with the wider hit
 * target a smaller control needs.
 */
export const FloatingPillButton = React.forwardRef<
  HTMLButtonElement,
  React.ComponentPropsWithoutRef<"button"> & { glyphOnly?: boolean }
>(function FloatingPillButton(
  { glyphOnly = false, className, type = "button", ...props },
  ref,
) {
  return (
    <button
      ref={ref}
      type={type}
      {...props}
      {...sx(
        glyphOnly
          ? [
              floatingPill.icon,
              floatingPill.pressable,
              floatingPill.pressableWide,
            ]
          : [floatingPill.pill, floatingPill.pressable],
        className,
      )}
    />
  );
});
