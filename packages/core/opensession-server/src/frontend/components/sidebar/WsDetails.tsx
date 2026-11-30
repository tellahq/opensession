import type { WsCardRow } from "../../lib/sidebar-hover";
import { workspaceMainSession } from "../../lib/sidebar-workspaces";
import { RepoBar } from "../RepoBar";
import { WorkspaceFacts } from "../session/WorkspaceTitlePopover";

/**
 * The workspace's facts at the foot of its sidebar hover card: repository
 * (switchable), created, agent cost and tokens across its sessions,
 * branches, and what its sessions started. New layout only: there the tabs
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
            variant="card"
          />
        ) : undefined
      }
      active
      className="mt-3 border-t border-line pt-2"
      onOpenSession={onClose}
    />
  );
}
