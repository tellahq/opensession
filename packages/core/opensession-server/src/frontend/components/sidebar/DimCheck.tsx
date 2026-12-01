import * as stylex from "@stylexjs/stylex";
import { popup } from "../../ui/popup-styles";
import { color } from "../../ui/tokens.stylex";
import { IconCheck } from "../icons";

const styles = stylex.create({ dim: { color: color.dim } });

/**
 * A menu's or a sheet's check in dim ink rather than the accent. It is
 * `Menu.Check` with one more style, drawn here because that primitive takes
 * no StyleX of a caller's (its className would tie with its own colour).
 */
export function DimCheck({ on, size = 20 }: { on: boolean; size?: 20 | 22 }) {
  return (
    <IconCheck
      size={size}
      aria-hidden
      {...stylex.props(popup.check, !on && popup.checkOff, styles.dim)}
    />
  );
}
