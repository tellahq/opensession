import { useLayoutEffect, useRef } from "react";
import type { Dispatch, RefObject, SetStateAction } from "react";
import { archiveSessionApi, deleteSessionApi } from "../lib/api";
import { errorMessage } from "../lib/error-message";
import { toast } from "../ui/toast";
import type { ActiveViewTab } from "../lib/active-view-tab";
import type { Route } from "../lib/app-route";
import { sessionNeverRan } from "../lib/landing-session";
import { neighbourTab } from "../lib/tab-order";
import type { OpenNextSidebarItem } from "../lib/sidebar-types";
import { openSidebarItemAfterSelected } from "../lib/sidebar-next";
import type { UnifiedSession } from "../lib/types";
import type { WorkspacePaneTab } from "../lib/workspace-pane-tabs";

type SessionLifecycleParams = {
  route: Route;
  navigate: (next: Route, opts?: { replace?: boolean }) => void;
  goBack: () => void;
  currentSession: UnifiedSession | null;
  workspaceSessions: UnifiedSession[];
  /** Left-to-right ids of the tab bar holding a session, panes included. */
  tabOrderFor: (sessionId: string) => string[];
  activeWorkspaceId: string | null;
  openWsPanes: WorkspacePaneTab[];
  activeViewTab: ActiveViewTab;
  setActiveViewTab: (tab: ActiveViewTab) => void;
  pendingSessionId: string | null;
  pendingTimer: RefObject<ReturnType<typeof setTimeout> | undefined>;
  abandonedSessionCreatesRef: RefObject<Set<string>>;
  suppressWsSeedRef: RefObject<boolean>;
  setPendingSessionId: Dispatch<SetStateAction<string | null>>;
  setOptimisticSession: Dispatch<SetStateAction<UnifiedSession | null>>;
  setHiddenEmptySessionIds: Dispatch<SetStateAction<Set<string>>>;
  patch: (id: string, patch: Partial<UnifiedSession>) => void;
  inject: (session: UnifiedSession, opts?: { sticky?: boolean }) => void;
  remove: (id: string) => void;
  unstick: (id: string) => void;
  refresh: () => void;
  confirmRunningClose: (session: UnifiedSession, onConfirm: () => void) => void;
  confirmRunningCloses: (
    sessions: UnifiedSession[],
    onConfirm: () => void,
  ) => void;
  rememberArchived: (ids: string[]) => void;
  dropStalePins: (sessions: UnifiedSession[]) => void;
  openNewSessionInWorkspace: (
    src: UnifiedSession,
    mode: "share" | "stack" | "ask",
    prompt?: string,
  ) => void;
};

export function useSessionLifecycle({
  route,
  navigate,
  goBack,
  currentSession,
  workspaceSessions,
  tabOrderFor,
  activeWorkspaceId,
  openWsPanes,
  activeViewTab,
  setActiveViewTab,
  pendingSessionId,
  pendingTimer,
  abandonedSessionCreatesRef,
  suppressWsSeedRef,
  setPendingSessionId,
  setOptimisticSession,
  setHiddenEmptySessionIds,
  patch,
  inject,
  remove,
  unstick,
  refresh,
  confirmRunningClose,
  confirmRunningCloses,
  rememberArchived,
  dropStalePins,
  openNewSessionInWorkspace,
}: SessionLifecycleParams) {
  /** Un-archive a closed session, back among the workspace's tabs. Shared by
   *  the strip's history button and the header ⋯ menu that stands in for it. */
  async function restoreSession(s: UnifiedSession) {
    await (async () => {
      await archiveSessionApi(s.id, false);
    })().catch(async (e) => {
      console.error("Restore failed:", e);
    });
    refresh();
  }

  // Close a tab = archive the session: it leaves the strip and the active list,
  // but stays recoverable from Archived. An empty session that never ran has
  // nothing to recover, so it's deleted outright instead of cluttering
  // Archived. The local list updates before the request returns so closing
  // feels instant. Shared by the tab ×, the tab context menu, and ⌘W.
  /** The open workspace pane a strip tab id stands for, if it is one. */
  const paneOfTab = (id: string): WorkspacePaneTab | null =>
    (activeWorkspaceId &&
      openWsPanes.find((pane) => id.startsWith(`${pane}:`))) ||
    null;
  const closeSessionNow = async (
    s: UnifiedSession,
    preferredNext?: UnifiedSession,
  ) => {
    const neverRan = s.source === "opensession" && sessionNeverRan(s);
    const pendingCreate = neverRan && s.id === pendingSessionId;
    const wasOpen = currentSession?.id === s.id;
    // No split bookkeeping here: a closed tab stops being live, so the split
    // resolves without it, and collapses on its own once a bar is emptied.
    // Leaving the id in the record means restoring the session later puts it
    // back in the bar it was closed from.
    // The tab beside it takes over, right first, like a browser: closing the
    // fifth tab lands on the sixth (or the fourth), not back on the first. A
    // workspace pane next to it counts; the closing session's own panes don't.
    const neighbourId =
      wasOpen && !preferredNext
        ? neighbourTab(
            tabOrderFor(s.id),
            s.id,
            (id) =>
              (id !== s.id && workspaceSessions.some((c) => c.id === id)) ||
              !!paneOfTab(id),
          )
        : null;
    const neighbourPane = neighbourId ? paneOfTab(neighbourId) : null;
    const next =
      wasOpen && !neighbourPane
        ? (preferredNext ??
          workspaceSessions.find((c) => c.id === neighbourId) ??
          workspaceSessions.find((c) => c.id !== s.id))
        : null;
    // Closing the last session doesn't have to conjure a new one: a workspace
    // pane (Review, Conversation, Video) renders without a session, so the
    // strip is left holding just that tab. The foregrounded pane wins, so
    // closing the session you were reading Review beside stays on Review.
    const survivingPane =
      wasOpen && !next && activeWorkspaceId
        ? (neighbourPane ??
          openWsPanes.find((pane) => pane === activeViewTab) ??
          openWsPanes[0] ??
          null)
        : null;
    // Closing the workspace's last tab archives the workspace, so move on down
    // the sidebar like archiving its row does. Opened before the row leaves the
    // list, which is what the sidebar counts from. Only with no row after it
    // does the emptied workspace offer a new session.
    const movedOnInSidebar =
      wasOpen && !next && !survivingPane && openSidebarItemAfterSelected();
    const needsNewSessionComposer =
      wasOpen && !next && !survivingPane && !movedOnInSidebar;
    if (pendingCreate) {
      // The create response owns cleanup from here. Mark it abandoned before
      // removing the optimistic shell so a late response cannot resurrect it.
      abandonedSessionCreatesRef.current.add(s.id);
      clearTimeout(pendingTimer.current);
      setPendingSessionId(null);
      setOptimisticSession(null);
      unstick(s.id);
    }
    if (neverRan) {
      remove(s.id);
    } else {
      patch(s.id, { archived: true, archivedReason: "manual" });
    }
    if (wasOpen) {
      if (next) navigate({ view: "session", id: next.id });
      else if (survivingPane && activeWorkspaceId) {
        setActiveViewTab(survivingPane);
        // The pane is already open, so the workspace landing has nothing to
        // decide: arm its one-shot suppress.
        suppressWsSeedRef.current = true;
        navigate({
          view: "workspace",
          id: activeWorkspaceId,
          tab: survivingPane,
        });
      }
    }
    try {
      if (neverRan && !pendingCreate) await deleteSessionApi(s.id, false);
      else if (!neverRan) {
        await archiveSessionApi(s.id, true);
        rememberArchived([s.id]);
      }
    } catch (e) {
      console.error("Close failed:", e);
      if (neverRan) {
        setHiddenEmptySessionIds((hidden) => {
          if (!hidden.has(s.id)) return hidden;
          const next = new Set(hidden);
          next.delete(s.id);
          return next;
        });
        inject(s);
      } else {
        patch(s.id, { archived: false, archivedReason: undefined });
      }
      if (wasOpen) navigate({ view: "session", id: s.id });
      return;
    }
    if (wasOpen && needsNewSessionComposer && activeWorkspaceId) {
      navigate({ view: "workspace", id: activeWorkspaceId });
      openNewSessionInWorkspace(s, "share");
    }
    refresh();
  };
  const closeSession = (s: UnifiedSession) =>
    confirmRunningClose(s, () => void closeSessionNow(s));
  const deleteSessionFromTab = async (
    session: UnifiedSession,
    cleanWorktree: boolean,
  ) => {
    const wasOpen = currentSession?.id === session.id;
    const neighbourId = wasOpen
      ? neighbourTab(
          tabOrderFor(session.id),
          session.id,
          (id) =>
            id !== session.id && workspaceSessions.some((c) => c.id === id),
        )
      : null;
    const next = wasOpen
      ? (workspaceSessions.find((c) => c.id === neighbourId) ??
        workspaceSessions.find((candidate) => candidate.id !== session.id))
      : undefined;
    await deleteSessionApi(session.id, cleanWorktree);
    remove(session.id);
    if (wasOpen) {
      if (next) navigate({ view: "session", id: next.id });
      else if (activeWorkspaceId)
        navigate({ view: "workspace", id: activeWorkspaceId });
      else goBack();
    }
    refresh();
  };

  const archiveSessionFromSidebar = (
    s: UnifiedSession,
    openNext: OpenNextSidebarItem | null,
  ) => {
    const archive = async () => {
      const wasOpen = route.view === "session" && route.id === s.id;
      if (wasOpen && !openNext?.()) goBack();
      patch(s.id, {
        archived: true,
        archivedReason: "manual",
      });
      try {
        await archiveSessionApi(s.id, true);
        rememberArchived([s.id]);
      } catch (e) {
        console.error("Archive failed:", e);
        patch(s.id, {
          archived: false,
          archivedReason: undefined,
        });
        if (wasOpen) navigate({ view: "session", id: s.id });
        // The session comes back as it was, so say why, or the click reads
        // as a button that does nothing.
        toast(errorMessage(e, "Couldn't archive the session"), {
          variant: "error",
        });
        return;
      }
      dropStalePins([s]);
      refresh();
    };
    confirmRunningClose(s, () => void archive());
  };

  const archiveSessionsFromCatchUp = (sessions: UnifiedSession[]) => {
    const archive = async () => {
      await (async () => {
        await Promise.all(sessions.map((c) => archiveSessionApi(c.id, true)));
        // Swiping through the deck archives fast — one entry per
        // card keeps ⌘Z an undo of the last swipe, not of the
        // whole session.
        rememberArchived(sessions.map((c) => c.id));
      })().catch(async (e) => {
        console.error("Archive failed:", e);
      });
      refresh();
    };
    confirmRunningCloses(sessions, () => void archive());
  };

  const closeSessionRef = useRef(closeSession);
  useLayoutEffect(() => {
    closeSessionRef.current = closeSession;
  });

  return {
    closeSessionNow,
    closeSession,
    deleteSessionFromTab,
    restoreSession,
    archiveSessionFromSidebar,
    archiveSessionsFromCatchUp,
    closeSessionRef,
  };
}
