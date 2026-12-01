import { SIDEBAR_RAIL, SIDEBAR_ROW_TITLE } from "../../lib/sidebar-classes";
import { StatusDot } from "../../ui/status";
import { IconDesk } from "../icons";
import { SidebarRowButton } from "./SidebarRowButton";

/**
 * Your Desk, the first row of the sessions list.
 *
 * The Desk is one standing session per person that coordinates the others:
 * it answers quick questions, keeps the todo list, starts and steers the
 * sessions below it, and opens them for you. It sits above every lane rather
 * than in one, because it is never work in progress of its own.
 *
 * Like the draft row it is a plain row, not a `SidebarItem`: a Desk is never
 * pinned, renamed, archived or swiped, so none of those actions belong on it.
 * The lamp is the same mark the native app gives the Desk; while a turn runs
 * the rail shows the usual running dot instead.
 */
export function DeskRow({
  selected,
  running,
  onClick,
}: {
  selected: boolean;
  running: boolean;
  onClick: () => void;
}) {
  return (
    <SidebarRowButton
      row={{ layout: "rail", selected, chips: 1 }}
      data-sidebar-row=""
      data-selected={selected || undefined}
      data-running={running || undefined}
      onClick={onClick}
      aria-label={running ? "Desk, working" : "Desk"}
    >
      <span className={SIDEBAR_RAIL}>
        {running ? (
          <StatusDot state="running" />
        ) : (
          <IconDesk className="shrink-0 text-dim" size={20} />
        )}
      </span>
      <span className={SIDEBAR_ROW_TITLE}>Desk</span>
    </SidebarRowButton>
  );
}
