import * as stylex from "@stylexjs/stylex";
import { MenuCheck } from "../../ui/menu";
import { color, space } from "../../ui/tokens.stylex";

const styles = stylex.create({
  dim: { color: color.dim },
  /** A row whose label runs to two lines: the tick hangs from the first. */
  top: { alignSelf: "flex-start", marginTop: space.s2 },
  /** The same, beside a row that pads its lines 4px deeper (a pull request). */
  deep: { alignSelf: "flex-start", marginTop: space.s8 },
});

/**
 * The picked row's tick in this area's pickers: `Menu.Check` at the row's dim
 * ink rather than the accent.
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
    <MenuCheck
      on={on}
      xstyle={[
        styles.dim,
        top === "deep" ? styles.deep : top ? styles.top : null,
      ]}
    />
  );
}
