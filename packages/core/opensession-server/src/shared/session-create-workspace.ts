/** Whether a session works in no checkout its workspace owns: it asked for one
 *  of its own, or it hands work out and only reads. A coordinator that writes
 *  code is a code session like any other. */
export function hasOwnCheckout(session: {
  mode: "code" | "ask" | "scratch";
  isolatedWorktree?: boolean;
  coordinator?: boolean;
}): boolean {
  return (
    !!session.isolatedWorktree ||
    (!!session.coordinator && session.mode !== "code")
  );
}

/** A create may only join a workspace whose repository and checkout it uses. */
export function canJoinCreateWorkspace(
  workspace: {
    repo?: string;
    worktreeDir?: string;
    branch?: string;
    space?: true;
    sidebarProject?: boolean;
  },
  destination: {
    repo?: string;
    mode: "code" | "ask" | "scratch";
    /** PR asks read the PR worktree instead of the pinned Ask checkout. */
    fromPr?: boolean;
    branch?: string;
    /** The session works in no checkout the workspace owns. */
    ownCheckout?: boolean;
  },
): boolean {
  // A project folder only files sessions: one with a checkout of its own can
  // be about any repository, or start before the folder has one.
  if (workspace.sidebarProject && destination.ownCheckout) return true;
  // A legacy space's coordinator is a Scratch session even when the space
  // has a project (server/coordinator.ts): the project is where its
  // threads run.
  if (workspace.space && destination.mode === "scratch") return true;
  if ((workspace.repo || undefined) !== (destination.repo || undefined))
    return false;
  // Repo-less workspaces own a scratch directory which their sessions share.
  if (!workspace.repo && !workspace.branch) return true;
  if (!workspace.worktreeDir || destination.mode === "code") return true;
  return (
    destination.mode === "ask" &&
    destination.fromPr === true &&
    !!destination.branch &&
    destination.branch === workspace.branch
  );
}
