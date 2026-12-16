import * as stylex from "@stylexjs/stylex";
import { APP_BODY } from "./app-shell-classes";
import { cn } from "../ui/cn";
import { appBodyMarker } from "../ui/markers.stylex";
import { radius } from "../ui/tokens.stylex";
import { paneScale } from "./shell.stylex";

const styles = stylex.create({
  // Keep the panel, its masks and split corners on the same window curve.
  singleSidebar: {
    "--pane-r": radius.card,
    "--desktop-header-h": paneScale.rowSingleSidebar,
  },
});

/**
 * The app body's own props: its look, and the shell state it carries for
 * everything inside it.
 *
 * - `data-new-layout`, `data-sidebar-collapsed`, `data-mobile-detail` are read
 *   by StyleX through `appBodyMarker` (`stylex.when.ancestor`). The minibar
 *   shows on desktop only, so a phone is never the new layout.
 * - `mobile-detail` / `mobile-root` and `sidebar-collapsed` stay as class
 *   hooks: the pane, the workspace shell and the session header read them
 *   from an ancestor, and base CSS hides the WCO nav pane by the same pair.
 */
export function appBodyProps(state: {
  phone: boolean;
  calmLayout: boolean;
  sidebarCollapsed: boolean;
  mobileDetail: boolean;
}) {
  const { phone, sidebarCollapsed, mobileDetail } = state;
  return {
    "data-new-layout": !phone || undefined,
    "data-single-sidebar": (!phone && state.calmLayout) || undefined,
    "data-sidebar-collapsed": sidebarCollapsed || undefined,
    "data-mobile-detail": mobileDetail || undefined,
    className: cn(
      APP_BODY,
      stylex.props(
        appBodyMarker,
        !phone && state.calmLayout && styles.singleSidebar,
      ).className,
      mobileDetail ? "mobile-detail" : "mobile-root",
      sidebarCollapsed && "sidebar-collapsed",
    ),
  };
}
