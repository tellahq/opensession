import * as stylex from "@stylexjs/stylex";
import { IconCheck } from "../icons";
import { color, space } from "../../ui/tokens.stylex";

const styles = stylex.create({
  check: { flexShrink: 0, color: color.dim },
  off: { visibility: "hidden" },
  /** A row whose label runs to two lines: the tick hangs from the first. */
  top: { alignSelf: "flex-start", marginTop: space.s2 },
  /** The same, beside a row that pads its lines 4px deeper (a pull request). */
  deep: { alignSelf: "flex-start", marginTop: space.s8 },
});

/**
 * The picked row's tick in this area's pickers: `Menu.Check`'s shape at the
 * row's dim ink rather than the accent. Its own element, because a second
 * StyleX colour handed to `Menu.Check` would be settled by stylesheet order.
 */
export function RowCheck({
  on,
  top,
}: {
  on: boolean;
  /** Hang from the first of two lines; `deep` beside a padded row. */
  top?: boolean | "deep";
}) {
  return (
    <IconCheck
      size={20}
      aria-hidden
      {...stylex.props(
        styles.check,
        !on && styles.off,
        top === "deep" ? styles.deep : top && styles.top,
      )}
    />
  );
}
