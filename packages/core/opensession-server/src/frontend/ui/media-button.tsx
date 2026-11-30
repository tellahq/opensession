import * as React from "react";
import * as stylex from "@stylexjs/stylex";
import { focusStyles } from "./focus-styles";
import { sx } from "./sx";
import { color, space } from "./tokens.stylex";

const styles = stylex.create({
  base: {
    display: "block",
    minWidth: 0,
    borderWidth: 0,
    padding: space.s0,
    backgroundColor: color.transparent,
    color: "inherit",
    textAlign: "start",
    cursor: "pointer",
  },
  zoom: { cursor: "zoom-in" },
});

/**
 * A picture you press to see it bigger or open it: a thumbnail, a frame in a
 * strip, a screenshot in a card. The picture is the whole control, so there is
 * no plate, padding or hover wash of the button's own; the image inside
 * carries the look. The focus ring follows the element's corner, so a caller
 * gives the button the same `rounded-*` as the picture it holds, and places it
 * with `className` (layout only).
 *
 * `zoom` is for a press that opens the lightbox on the same picture, where the
 * zoom cursor says what will happen.
 */
export function MediaButton({
  zoom = false,
  type = "button",
  className,
  ...props
}: React.ComponentProps<"button"> & { zoom?: boolean }) {
  return (
    <button
      type={type}
      {...sx([styles.base, zoom && styles.zoom, focusStyles.ring], className)}
      {...props}
    />
  );
}
