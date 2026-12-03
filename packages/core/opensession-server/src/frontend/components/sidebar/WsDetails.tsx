import * as stylex from "@stylexjs/stylex";
import type { WsCardRow } from "../../lib/sidebar-hover";
import { workspaceMainSession } from "../../lib/sidebar-workspaces";
import { WorkspaceFacts } from "../session/WorkspaceTitlePopover";
import { color, space, stroke } from "../../ui/tokens.stylex";

const styles = stylex.create({
  facts: {
    marginTop: space.s12,
    borderTopStyle: "solid",
    borderTopWidth: stroke.hairline,
    borderTopColor: color.line,
    paddingTop: space.s8,
  },
});

/**
 * What the workspace's sessions started, at the foot of its sidebar hover
 * card. New layout only. No repository or branch: the row's tile names the
 * repo, its PR chip says where the work goes, and switching or attaching a
 * repo is "Change repository" in the row's right-click menu.
 */
export function WsDetails({
  row,
  onClose,
}: {
  row: WsCardRow;
  /** Close the card: a started session in the list opens itself. */
  onClose?: () => void;
}) {
  const main = workspaceMainSession(row);
  if (!main) return null;
  return (
    <WorkspaceFacts
      session={main}
      sessions={row.sessions}
      startedFrom={row.sessions.map((session) => session.id)}
      active
      compact
      className={stylex.props(styles.facts).className}
      onOpenSession={onClose}
    />
  );
}
