import * as stylex from "@stylexjs/stylex";
import { useEffect, type ReactNode } from "react";
import { useIsPhone } from "../../hooks/useIsPhone";
import { useCalmLayout } from "../../lib/calm-layout";
import {
  appShellStyles,
  NEW_LAYOUT_LIGHTS_ROW_PX,
} from "../../lib/app-shell-classes";
import { os1Shell } from "../../lib/os1-shell";
import { cn } from "../../ui/cn";
import { geometry } from "../../ui/tokens.stylex";

const styles = stylex.create({
  /**
   * The window row's own stretch while the sidebar is closed and nothing
   * else fills the row: no tabs, and a page that brings its own header (a
   * channel, Notifications, Reports). The traffic lights, the sidebar toggle
   * and back and forward float in this row, as they do beside a session's
   * tabs, and the panel starts under it instead of running up beneath them.
   * Hidden beside tabs or a header, where those already hold the row.
   * `wco-chrome` keeps it a drag region in the desktop shell.
   */
  fill: {
    height: geometry.desktopHeaderHeight,
    minWidth: 0,
    flex: 1,
    display: {
      default: null,
      ":is([data-pane-top-row-tabs] ~ *)": "none",
      ":is(:not(:empty) + *)": "none",
    },
  },
  /** A strip still loading holds the row's height, so the page under it
   *  starts where it will stay once the tabs land. */
  pendingStrip: { height: geometry.desktopHeaderHeight },
});

/**
 * The top of the pane: the page's top bar (`children`) and the session tab
 * strip.
 *
 * By default the strip is a band under the bar. In the new layout the two
 * share one window row, strip first: the tabs are the name of what is open,
 * so the bar keeps only its trailing controls. The strip is rendered here and
 * not portaled into the header, which remounts with every session, so its
 * scroll position and reorder state survive a change of tab.
 *
 * What lays itself out around the strip reads where it is from the
 * `tabStripVisible` prop the pane hands down (TabStripPlacement).
 *
 * `pageRow` says the bar is a page's own title and controls (Pull requests,
 * Issues, Tasks), not a session's header. With no strip beside it, that row
 * is the top of the panel rather than chrome above it, so the panel starts
 * at the window's top the way Analytics, Reports and Automations do.
 *
 * `sidebarCollapsed`: with the sidebar closed, the traffic lights, the
 * sidebar toggle and back and forward have no sidebar row to sit in. They
 * float at the pane's top left, so every page keeps this row then, the way a
 * session does beside its tabs: a page's title moves up into it, and a page
 * with its own header (a channel, Notifications) gets the row empty, with
 * the panel starting under it.
 */
export function PaneTopRow({
  strip,
  stripPending = false,
  pageRow = false,
  sidebarCollapsed = false,
  children,
}: {
  strip: ReactNode;
  /** The route will have a strip, but its tabs are still loading. The row
   *  keeps the strip's share of it from the first paint, so the panel's
   *  outline and the bar's controls start where they will stay. */
  stripPending?: boolean;
  pageRow?: boolean;
  sidebarCollapsed?: boolean;
  children: ReactNode;
}) {
  const isPhone = useIsPhone();
  const newLayout = !isPhone;
  const calm = useCalmLayout();
  // Standalone tabs live inside the page, even while the strip is loading.
  const inPanel = calm || (pageRow && !strip && !sidebarCollapsed);
  // Single sidebar uses the shell's standard 48px row, with or without
  // native window controls. Only the attached strip uses the shorter row.
  useEffect(() => {
    os1Shell()?.setTitlebarHeight?.(
      newLayout && !calm ? NEW_LAYOUT_LIGHTS_ROW_PX : 48,
    );
  }, [newLayout, calm]);
  if (!newLayout) {
    return (
      <>
        {children}
        {strip && (
          <div {...stylex.props(appShellStyles.stripSlot)}>{strip}</div>
        )}
      </>
    );
  }
  return (
    <div
      {...stylex.props(appShellStyles.paneTopRow)}
      data-pane-top-row
      data-in-panel={inPanel || undefined}
    >
      {(strip || stripPending) && (
        <div
          {...stylex.props(appShellStyles.paneTopRowTabs)}
          data-pane-top-row-tabs
        >
          {/* A pending strip still has to read as not `:empty`. */}
          {strip || (
            <span aria-hidden="true" {...stylex.props(styles.pendingStrip)} />
          )}
        </div>
      )}
      {children}
      {sidebarCollapsed && (
        // The span keeps the box from reading as `:empty`, which is how the
        // row and the panel under it tell that the row holds something.
        <div
          className={cn("wco-chrome", stylex.props(styles.fill).className)}
          aria-hidden="true"
        >
          <span />
        </div>
      )}
    </div>
  );
}
