import * as stylex from "@stylexjs/stylex";
import { geometry } from "./tokens.stylex";

/** Text a screen reader reads and the page doesn't show: a live status, a
 *  label an icon stands in for. Spread it with stylex.props, or pass it as
 *  a primitive's `xstyle`. */
export const a11y = stylex.create({
  visuallyHidden: {
    position: "absolute",
    width: geometry.hairline,
    height: geometry.hairline,
    padding: 0,
    margin: `-${geometry.hairline}`,
    overflow: "hidden",
    clipPath: "inset(50%)",
    whiteSpace: "nowrap",
    borderWidth: 0,
  },
});
