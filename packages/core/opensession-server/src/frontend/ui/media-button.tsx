import type * as React from "react";
import * as stylex from "@stylexjs/stylex";
import { focusStyles } from "./focus-styles";
import { sx, type Styles } from "./sx";
import { color, corner, radius, space } from "./tokens.stylex";

const styles = stylex.create({
  button: {
    display: "block",
    flexShrink: 0,
    cursor: "zoom-in",
    borderWidth: 0,
    borderStyle: "none",
    borderRadius: radius.control,
    ["cornerShape"]: corner.squircle,
    backgroundColor: color.transparent,
    padding: space.s0,
    lineHeight: 0,
  },
});

/**
 * A picture that opens bigger: the button around a thumbnail that opens it in
 * the lightbox. No plate and no wash, since the picture is the control; the
 * zoom cursor and the focus ring say it can be pressed. Its corner is the
 * card step, so round the image inside it the same (`rounded-lg`).
 */
export function MediaButton({
  className,
  xstyle,
  type = "button",
  ...props
}: React.ComponentProps<"button"> & {
  /** StyleX merged last in the primitive's own stylex.props call, so it wins
   *  by argument order. Never pass StyleX through `className`. */
  xstyle?: Styles;
}) {
  return (
    <button
      type={type}
      {...sx([styles.button, focusStyles.ring, xstyle], className)}
      {...props}
    />
  );
}
