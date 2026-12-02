import * as stylex from "@stylexjs/stylex";
import { useEffect } from "react";
import { IconChevronLeft, IconChevronRight, IconSearch } from "./icons";
import { Tooltip } from "../ui/tooltip";
import { useShortcutKeys } from "../hooks/useShortcutBindings";
import { matchesShortcut } from "../lib/shortcuts";
import { Button } from "../ui/button";
import { layer, space } from "../ui/tokens.stylex";
import { platform } from "../lib/shell.stylex";

const styles = stylex.create({
  // Its buttons are ghost icon Buttons; the cluster opts out of the window's
  // drag region so the desktop shell lets clicks through to them. Phones
  // have no window row to put it in.
  nav: {
    WebkitAppRegion: "no-drag",
    appRegion: "no-drag",
  },
  /** In the sidebar's chrome row, at its right edge. */
  navRow: {
    display: "flex",
    alignItems: "center",
    gap: space.s2,
    marginLeft: "auto",
  },
  /**
   * The floating copy for a collapsed sidebar, beside the re-open control
   * on the lights' line. Shown only in the desktop shell (or an installed
   * PWA with window controls overlay); there the pane starts at x=0 under
   * the traffic lights, so it clears them, or what the minibar leaves of
   * them.
   */
  navPane: {
    position: "absolute",
    top: platform.navTop,
    left: {
      default: platform.navLeft,
      ":is(html.wco *):not(:is([data-minibar] ~ * *))": platform.navLeftWco,
      ":is(html.wco [data-minibar] ~ * *)": platform.navLeftMinibar,
    },
    zIndex: layer.float,
    display: {
      default: "none",
      ":is(html:is(.wco, .desktop-shell) .app-body.sidebar-collapsed .detail-pane *)":
        "flex",
    },
    alignItems: {
      default: null,
      ":is(html:is(.wco, .desktop-shell) .app-body.sidebar-collapsed .detail-pane *)":
        "center",
    },
    gap: {
      default: null,
      ":is(html:is(.wco, .desktop-shell) .app-body.sidebar-collapsed .detail-pane *)":
        space.s2,
    },
  },
});

/**
 * Back/forward cluster for Window Controls Overlay mode.
 *
 * When the app runs as the Open Session desktop shell or an installed desktop PWA with
 * `display_override: window-controls-overlay`, the OS titlebar collapses to
 * just the window-control buttons overlaid on our own content — which also
 * takes the browser's back/forward buttons with it. There is no dedicated
 * titlebar band: the window's first content row is the titlebar (drag regions
 * + traffic-light inset live in the `html.wco` rules in base.css). The
 * cluster carries the in-app back/forward, wired to the same history the
 * router drives (pushState / popstate), and sits at the right edge of the
 * sidebar's top chrome row. The `pane` variant is a floating fallback in the
 * detail pane, shown only while the sidebar is collapsed (its row — and the
 * primary cluster with it — is display:none then). Rendered always but
 * `display:none` outside WCO — the class is set by the WCO detection script
 * in index.html, which also covers the Electron desktop shell where the
 * display-mode media query never matches.
 */
export function TitleBar({
  pane,
  onSearch,
}: {
  pane?: boolean;
  onSearch?: () => void;
}) {
  const commandMenuKeys = useShortcutKeys("command-menu");
  const backKeys = useShortcutKeys("history-back");
  const forwardKeys = useShortcutKeys("history-forward");

  useEffect(() => {
    // App renders a second, pane-positioned copy for a collapsed sidebar. The
    // primary instance owns the listener so one keypress moves one history entry.
    if (pane) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (matchesShortcut(event, "history-back")) {
        event.preventDefault();
        history.back();
        return;
      }
      if (matchesShortcut(event, "history-forward")) {
        event.preventDefault();
        history.forward();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [pane]);

  return (
    <div {...stylex.props(styles.nav, pane ? styles.navPane : styles.navRow)}>
      <Tooltip label="Back" side="bottom" shortcut={backKeys ?? undefined}>
        <Button
          variant="ghost"
          size="md"
          icon={<IconChevronLeft size={24} />}
          onClick={() => history.back()}
          aria-label="Back"
        />
      </Tooltip>
      <Tooltip
        label="Forward"
        side="bottom"
        shortcut={forwardKeys ?? undefined}
      >
        <Button
          variant="ghost"
          size="md"
          icon={<IconChevronRight size={24} />}
          onClick={() => history.forward()}
          aria-label="Forward"
        />
      </Tooltip>
      {onSearch && (
        <Tooltip
          label="Command menu"
          side="bottom"
          shortcut={commandMenuKeys ?? undefined}
        >
          <Button
            variant="ghost"
            size="md"
            icon={<IconSearch size={24} />}
            onClick={onSearch}
            aria-label="Open command menu"
          />
        </Tooltip>
      )}
    </div>
  );
}
