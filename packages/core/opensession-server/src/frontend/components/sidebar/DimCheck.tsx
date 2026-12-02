import * as stylex from "@stylexjs/stylex";
import { MenuCheck } from "../../ui/menu";
import { color } from "../../ui/tokens.stylex";

const styles = stylex.create({ dim: { color: color.dim } });

/** A menu's or a sheet's check in dim ink rather than the accent. */
export function DimCheck({ on, size = 20 }: { on: boolean; size?: 20 | 22 }) {
  return <MenuCheck on={on} size={size} xstyle={styles.dim} />;
}
