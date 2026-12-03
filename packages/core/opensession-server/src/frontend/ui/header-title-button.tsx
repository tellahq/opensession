import * as React from "react";
import { paneScale } from "../lib/shell.stylex";
import { ControlScale } from "./control-scale";
import * as stylex from "@stylexjs/stylex";
import { headerTitle } from "./header-title";
import { sx } from "./sx";
import { color, space } from "./tokens.stylex";

const styles = stylex.create({
  button: {
    display: "flex",
    alignItems: "center",
    gap: space.s8,
    cursor: "pointer",
    textAlign: "left",
    borderWidth: 0,
    color: "inherit",
    backgroundColor: {
      default: null,
      ":is([data-popup-open])": color.hover,
    },
  },
  scaleHeader: {
    height: paneScale.chromeControl,
    minHeight: paneScale.chromeControl,
  },
});

/**
 * The header's title as a control: the name in its hover box, opening what
 * the name stands for (the workspace card). A popover renders its trigger as
 * this, so the title's look lives with the title's other pieces.
 */
export const HeaderTitleButton = React.forwardRef<
  HTMLButtonElement,
  React.ComponentPropsWithoutRef<"button">
>(function HeaderTitleButton({ className, type = "button", ...props }, ref) {
  // In the session header's 30px row (ui/control-scale) it is 30px tall.
  const scale = React.useContext(ControlScale);
  return (
    <button
      ref={ref}
      type={type}
      {...props}
      {...sx(
        [
          headerTitle.name,
          headerTitle.box,
          headerTitle.editable,
          styles.button,
          scale === "header" && styles.scaleHeader,
        ],
        className,
      )}
    />
  );
});
