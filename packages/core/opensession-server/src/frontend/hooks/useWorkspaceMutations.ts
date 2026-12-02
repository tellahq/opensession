import {
  archiveSessionApi,
  archiveWorkspaceApi,
  deleteWorkspaceApi,
  discardWorkspaceDraftApi,
  updateWorkspaceApi,
} from "../lib/api";
import type { Route } from "../lib/app-route";
import { archiveWorkspaceSessions } from "../lib/archive-workspace-sessions";
import type {
  DeleteWorkspaceOptions,
  OpenNextSidebarItem,
} from "../lib/sidebar-types";
import type { UnifiedSession } from "../lib/types";

type WorkspaceMutationsParams = {
  route: Route;
  navigate: (next: Route, opts?: { replace?: boolean }) => void;
  goBack: () => void;
  /** Stops the Sessions button returning to a deleted conversation. */
  forgetConversation: (route: Route) => void;
  /** The listed sessions, to find a deleted workspace's members. */
  sessions: readonly UnifiedSession[];
  patch: (id: string, patch: Partial<UnifiedSession>) => void;
  refreshSessions: () => void;
  refreshWorkspaces: () => void;
  confirmRunningCloses: (
    sessions: UnifiedSession[],
    onConfirm: () => void,
  ) => void;
  rememberArchived: (ids: string[]) => void;
  dropStalePins: (sessions: UnifiedSession[]) => void;
};

export function useWorkspaceMutations({
  route,
  navigate,
  goBack,
  forgetConversation,
  sessions,
  patch,
  refreshSessions,
  refreshWorkspaces,
  confirmRunningCloses,
  rememberArchived,
  dropStalePins,
}: WorkspaceMutationsParams) {
  const renameWorkspace = async (id: string, name: string) => {
    await (async () => {
      await updateWorkspaceApi(id, { name });
    })().catch(async (error) => {
      console.error("Rename workspace failed:", error);
    });
    refreshWorkspaces();
  };

  const renameWorkspaceFromSidebar = async (id: string, name: string) => {
    await (async () => {
      await updateWorkspaceApi(id, { name });
      refreshWorkspaces();
    })().catch(async (error) => {
      console.error("Rename workspace failed:", error);
    });
  };

  const archiveMembers = (sessions: UnifiedSession[]) =>
    archiveWorkspaceSessions(sessions, {
      patch,
      archiveSession: async (id) => {
        await archiveSessionApi(id, true);
      },
      archiveWorkspace: archiveWorkspaceApi,
      rememberArchived,
      dropStalePins,
      refreshSessions,
      // An archived workspace keeps its record on the server, so a lookup
      // would still find it. The Sessions button is told here instead.
      workspaceArchived: (workspaceId) =>
        forgetConversation({ view: "workspace", id: workspaceId }),
    });

  const archiveWorkspaceFromHeader = (members: UnifiedSession[]) => {
    if (!members.length) return;
    confirmRunningCloses(members, () => {
      goBack();
      void archiveMembers(members);
    });
  };

  const archiveWorkspaceFromSidebar = (
    sessions: UnifiedSession[],
    openNext: OpenNextSidebarItem | null,
  ) => {
    const archive = async () => {
      const openSessionId =
        route.view === "session" &&
        sessions.some((session) => session.id === route.id)
          ? route.id
          : null;
      if (openSessionId && !openNext?.()) goBack();
      // The archive registry is per-session; the workspace row disappears once
      // no live sessions remain.
      const ok = await archiveMembers(sessions);
      if (!ok && openSessionId)
        navigate({ view: "session", id: openSessionId });
    };
    confirmRunningCloses(sessions, () => void archive());
  };

  // Deleting a workspace deletes its sessions too. Forget all of them at
  // once: the lists still hold them until their refresh lands.
  const forgetDeletedWorkspace = (workspaceId: string) => {
    forgetConversation({ view: "workspace", id: workspaceId });
    for (const session of sessions)
      if (session.workspaceId === workspaceId)
        forgetConversation({ view: "session", id: session.id });
  };

  const deleteWorkspaceFromHeader = async (workspaceId: string) => {
    await deleteWorkspaceApi(workspaceId);
    forgetDeletedWorkspace(workspaceId);
    refreshWorkspaces();
    refreshSessions();
    if (route.view === "workspace" && route.id === workspaceId) goBack();
  };

  // A draft row may be a workspace whose sessions are all archived, so its
  // delete discards only the draft: deleting the workspace would take the
  // archived sessions with it.
  const deleteWorkspaceFromSidebar = async (
    workspaceId: string,
    options: DeleteWorkspaceOptions = {},
  ) => {
    // A workspace's session URL resolves to the session route, so an open
    // member session counts as the workspace being open.
    const wasOpen =
      (route.view === "workspace" && route.id === workspaceId) ||
      (route.view === "session" &&
        sessions.some(
          (session) =>
            session.id === route.id && session.workspaceId === workspaceId,
        ));
    await (async () => {
      if (options.draftOnly) await discardWorkspaceDraftApi(workspaceId);
      else await deleteWorkspaceApi(workspaceId);
    })().catch(async (error) => {
      console.error("Delete workspace failed:", error);
      throw error;
    });
    forgetDeletedWorkspace(workspaceId);
    refreshWorkspaces();
    refreshSessions();
    if (wasOpen) navigate({ view: "prs" });
  };

  return {
    renameWorkspace,
    renameWorkspaceFromSidebar,
    archiveWorkspaceFromHeader,
    archiveWorkspaceFromSidebar,
    deleteWorkspaceFromHeader,
    deleteWorkspaceFromSidebar,
  };
}
