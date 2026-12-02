import * as stylex from "@stylexjs/stylex";
import { SIDEBAR_RAIL, SIDEBAR_ROW_TITLE } from "../../lib/sidebar-classes";
import { StatusDot } from "../../ui/status";
import { IconHub } from "../icons";
import { color } from "../../ui/tokens.stylex";
import { SidebarRowButton } from "./SidebarRowButton";

const styles = stylex.create({
  glyph: { flexShrink: 0, color: color.dim },
});

/**
 * Your Hub, the first row of the sessions list. (The code still calls it the
 * Desk, its earlier name: `session.desk`, `/api/desk/*`.)
 *
 * The Hub is one standing session per person that coordinates the others:
 * it answers quick questions, keeps the todo list, starts and steers the
 * sessions below it, and opens them for you. It sits above every lane rather
 * than in one, because it is never work in progress of its own.
 *
 * Like the draft row it is a plain row, not a `SidebarItem`: a Hub is never
 * pinned, renamed, archived or swiped, so none of those actions belong on it.
 * It leads with the hub mark; while a turn runs the rail shows the usual
 * running dot instead.
 */
export function DeskRow({
  selected,
  running,
  onClick,
  onWarm,
}: {
  selected: boolean;
  running: boolean;
  onClick: () => void;
  /** Resolve the Desk ahead of the click (pointer over or focus). */
  onWarm?: () => void;
}) {
  return (
    <SidebarRowButton
      row={{ layout: "rail", selected, chips: 1 }}
      data-sidebar-row=""
      data-selected={selected || undefined}
      data-running={running || undefined}
      onClick={onClick}
      onPointerEnter={onWarm}
      onFocus={onWarm}
      aria-label={running ? "Hub, working" : "Hub"}
    >
      <span className={SIDEBAR_RAIL}>
        {running ? (
          <StatusDot state="running" />
        ) : (
          <IconHub {...stylex.props(styles.glyph)} size={20} />
        )}
      </span>
      <span className={SIDEBAR_ROW_TITLE}>Hub</span>
    </SidebarRowButton>
  );
}
