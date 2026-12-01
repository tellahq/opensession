import * as stylex from "@stylexjs/stylex";
import { SIDEBAR_ROW_TITLE, sidebarStyles } from "../../lib/sidebar-classes";
import type { WorkspaceSubagent } from "../../lib/sidebar-workspaces";
import { threadState, threadStatusLine } from "../../lib/session-threads";
import type { UnifiedSession } from "../../lib/types";
import { StatusDot, type StatusDotState } from "../../ui/status";
import { space } from "../../ui/tokens.stylex";
import { SidebarRowButton } from "./SidebarRowButton";

/** Indents the rail one step per level of delegation, then stops so a long
 *  chain keeps room for its titles. */
const styles = stylex.create({
  depth1: { marginLeft: space.s24 },
  depth2: { marginLeft: space.s40 },
  depth3: { marginLeft: space.s48 },
});
const DEPTH_INDENT = [styles.depth1, styles.depth2, styles.depth3] as const;

function dotState(session: UnifiedSession): StatusDotState {
  switch (threadState(session)) {
    case "working":
      return "running";
    case "blocked":
      // A failed run is red; a question for you, asked or marked, is blue.
      return session.lastRunError && !session.waitingForInput
        ? "failed"
        : "waiting";
    default:
      return "idle";
  }
}

/**
 * The workers the selected workspace delegated to, nested under its row: each
 * one's state dot on an indented rail, then its title. Click opens it.
 */
export function WorkerRows({
  items,
  selectedId,
  onOpen,
}: {
  items: readonly WorkspaceSubagent[];
  selectedId: string | null;
  onOpen: (session: UnifiedSession) => void;
}) {
  if (items.length === 0) return null;
  return (
    <div role="group" aria-label="Delegated workers">
      {items.map(({ session, depth }) => {
        const selected = session.id === selectedId;
        const status = threadStatusLine(session);
        return (
          <SidebarRowButton
            key={session.id}
            row={{ layout: "rail", chips: 1, selected }}
            data-sidebar-row=""
            data-sidebar-item-key={`session:${session.id}`}
            data-selected={selected || undefined}
            aria-current={selected ? "page" : undefined}
            aria-label={`${session.title}, worker, ${status}`}
            title={status}
            onClick={() => onOpen(session)}
          >
            <span
              {...stylex.props(
                sidebarStyles.rail,
                DEPTH_INDENT[Math.min(depth, DEPTH_INDENT.length) - 1],
              )}
              aria-hidden="true"
            >
              <StatusDot state={dotState(session)} />
            </span>
            <span className={SIDEBAR_ROW_TITLE}>{session.title}</span>
          </SidebarRowButton>
        );
      })}
    </div>
  );
}
