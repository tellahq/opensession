import * as stylex from "@stylexjs/stylex";
import type { WsCardRow } from "../../lib/sidebar-hover";
import { workspaceMainSession } from "../../lib/sidebar-workspaces";
import { RepoBar } from "../RepoBar";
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
 * The workspace's facts at the foot of its sidebar hover card: one quiet
 * `repo ⌄ · branch → target` line (the repo name opens the switch/attach
 * menu), and what its sessions started. New layout only: there the tabs
 * name what is open and these facts belong to the whole workspace, not one
 * tab, so the header's repo-tile card that used to hold them is gone.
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
  const switchable = !main.desk && !main.repoLess && Boolean(main.worktreeDir);
  return (
    <WorkspaceFacts
      session={main}
      sessions={row.sessions}
      startedFrom={row.sessions.map((session) => session.id)}
      repoControl={
        switchable ? (
          <RepoBar
            sessionId={main.id}
            primaryRepo={main.repo || "repository"}
            branch={main.branch}
            initialAttached={main.attachedRepos || []}
            variant="line"
          />
        ) : undefined
      }
      active
      compact
      className={stylex.props(styles.facts).className}
      onOpenSession={onClose}
    />
  );
}
