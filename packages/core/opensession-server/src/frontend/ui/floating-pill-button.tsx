import * as React from "react";
import * as stylex from "@stylexjs/stylex";
import { floatingPill } from "./floating-pill";
import { focusStyles } from "./focus-styles";

/**
 * A pressable floating pill (`ui/floating-pill`) as a button: the lid, its
 * hover wash and press, and the focus ring. `kind` picks the form: `pill`
 * (Load all, Scroll to the bottom), `icon` (the 32px circle) or `chip` (a
 * reply suggestion). `render` puts the same optics on an anchor, for a pill
 * that navigates.
 */
export const FloatingPillButton = React.forwardRef<
  HTMLButtonElement,
  Omit<React.ComponentPropsWithoutRef<"button">, "className" | "style"> & {
    kind?: "pill" | "icon" | "chip";
    render?: React.ReactElement<
      React.HTMLAttributes<HTMLElement> & { ref?: React.Ref<HTMLButtonElement> }
    >;
  }
>(function FloatingPillButton(
  { kind = "pill", render, type = "button", ...props },
  ref,
) {
  const optics = stylex.props(
    floatingPill.pressable,
    kind === "icon" && floatingPill.pressableWide,
    floatingPill[kind],
    focusStyles.ring,
  );
  if (render) return React.cloneElement(render, { ...props, ref, ...optics });
  return <button ref={ref} type={type} {...props} {...optics} />;
});
