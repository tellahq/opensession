import type { Workspace, UnifiedSession } from "./types";
import type { WsRow } from "./sidebar-types";

export function projectGroups(
  workspaces: readonly Workspace[],
  rows: readonly WsRow[],
  user: string,
  hidden: ReadonlySet<string>,
  snoozed: ReadonlySet<string>,
) {
  const name = user.toLowerCase();
  const groups = new Map<
    string,
    { workspace: Workspace; sessions: UnifiedSession[] }
  >();
  for (const workspace of workspaces) {
    if (!workspace.sidebarProject) continue;
    const key = "workspace:" + workspace.id;
    if (hidden.has(key) || snoozed.has(key)) continue;
    if (
      workspace.createdBy.toLowerCase() !== name &&
      !workspace.collaborators?.some(
        (person) => person.name.toLowerCase() === name,
      )
    )
      continue;
    groups.set(key, { workspace, sessions: [] });
  }
  for (const row of rows) {
    const group = groups.get(row.key);
    if (group)
      group.sessions = row.sessions.filter(
        (session) => !session.parentSessionId,
      );
  }
  return groups;
}
