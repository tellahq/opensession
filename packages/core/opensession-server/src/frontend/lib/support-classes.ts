import * as stylex from "@stylexjs/stylex";
import { classString } from "../ui/sx";
import {
  color,
  geometry,
  space,
  stroke,
} from "../ui/tokens.stylex";

/**
 * The bar across the top of each Support inbox column.
 *
 * The queue and the ticket beside it share one height, the app's own
 * `--desktop-header-h`, so the two columns and the sidebar's brand row all
 * start on one line. `wco-chrome` is what makes the row a drag region in the
 * desktop shell (base-platform.css reads it), which is why the box is drawn
 * even when it has nothing in it: a bar that came and went with the open
 * ticket would take the window's top edge with it, and the pane below would
 * jump by its height.
 *
 * Shared because two components fill it. The queue puts its name and count
 * here; the open ticket puts its subject and customer here (ConversationPane's
 * `headerInBar`), which is why that pane draws its own copy rather than being
 * handed one.
 */
const styles = stylex.create({
  bar: {
    display: "flex",
    height: geometry.desktopHeaderHeight,
    flexShrink: 0,
    alignItems: "center",
    gap: space.s8,
    borderBottomWidth: stroke.hairline,
    borderBottomStyle: "solid",
    borderBottomColor: color.divider,
    paddingInline: space.s16,
  },
});

export const SUPPORT_COLUMN_BAR = `wco-chrome ${classString(styles.bar)}`;
