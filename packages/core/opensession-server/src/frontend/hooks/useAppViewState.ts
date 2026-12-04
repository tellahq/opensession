import type { RefObject } from "react";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { z } from "zod";
import type { CommandMenuHandle } from "../components/CommandMenuHost";
import { getCurrentUser } from "../components/UserPicker";
import {
  getActiveViewTabKeys,
  saveActiveViewTab,
  type ActiveViewTab,
} from "../lib/active-view-tab";
import { openPrApi, type OpenedPr } from "../lib/api";
import { cachedOpenPrs, cachedRecentPr } from "../lib/chip-hover";
import { viewTabScope } from "../lib/kept-frames";
import type { Route } from "../lib/app-route";
import { resolveAnonymousUserPath } from "../lib/auth-ready";
import { BASE_PATH } from "../lib/base";
import { onTabSplitChanged } from "../lib/split-tabs";
import { onTabOrderChanged } from "../lib/tab-order";
import type { UnifiedSession } from "../lib/types";
import {
  requestReviewFocus,
  type ReviewFocus,
} from "../lib/workspace-pane-state";
import { useSubagentTabs } from "./useSubagentTabs";
import type { useWebSocket } from "./useWebSocket";
import type { TabDropTarget } from "../lib/tab-split-preview";
import { noteSlackActivity } from "../lib/slack-conversations";

const todosResponseSchema = z.object({ todos: z.array(z.unknown()) });

/** A PR as an entry point names it: by number, by branch, or both. */
export interface PrTarget {
  repo: string;
  number?: number;
  branch?: string;
  title?: string;
  /** The session that made it, when the entry point holds the PR's row. */
  sessionId?: string;
}

/** Where a PR opens. Without a workspace when its session has none. */
type PrLanding = Pick<OpenedPr, "sessionId" | "session" | "pr"> & {
  workspaceId?: string;
};

interface UseAppViewStateOptions {
  route: Route;
  navigate: ReturnType<typeof import("./useAppRoute").useAppRoute>["navigate"];
  sessionsRef: RefObject<UnifiedSession[]>;
  refreshWorkspaces: () => Promise<void>;
  openPrRef: RefObject<(repo: string, number: number) => void>;
  inject: (session: UnifiedSession, opts?: { sticky?: boolean }) => void;
  addHandler: ReturnType<typeof useWebSocket>["addHandler"];
}

export function useAppViewState({
  route,
  navigate,
  sessionsRef,
  refreshWorkspaces,
  openPrRef,
  inject,
  addHandler,
}: UseAppViewStateOptions) {
  // A "new tab" while a session is open is a *new session in that same session*, not
  // a whole new session — so it must NOT pop the new-session palette. It's a
  // visual fresh-start (one thread under the hood): bumping this counter tells the
  // open SessionViewer to clear its composer and scroll to the live edge. With no
  // session open there's nothing to stay in, so it falls back to the palette.
  const [newSessionSeq] = useState(0);
  // Which non-session view-tab is foregrounded. A single field makes "both open
  // at once" unrepresentable; the show-flags derive from it. The selection is
  // restored per workspace below rather than leaking across workspaces —
  // except a sub-agent link, which names its pane in the URL and so arrives
  // with that tab already chosen.
  const [activeViewTab, setActiveViewTabState] = useState<ActiveViewTab>(
    route.view === "session" && route.subagent?.length ? "subagent" : null,
  );
  const reviewActive = activeViewTab === "review";
  const conversationActive = activeViewTab === "conversation";
  const videoActive = activeViewTab === "video";
  const stagingActive = activeViewTab === "staging";
  const assetsActive = activeViewTab === "assets";
  const portalActive = activeViewTab === "portal";
  const desktopActive = activeViewTab === "desktop";
  const terminalActive = activeViewTab === "terminal";
  const subagentSelected = activeViewTab === "subagent";
  // Workspaces whose Review / Conversation / Preview environment view-tab is
  // present in the strip; empty by default (a tab is added when its pane is
  // first opened).
  const [reviewOpen, setReviewOpen] = useState<Set<string>>(
    () => new Set(getActiveViewTabKeys("review")),
  );
  // PR-backed workspaces (adopted from a PR — the ghpr ones) show Review by
  // default even when you land straight in one of their sessions; this tracks
  // their explicit closes, mirroring conversationClosed below.
  const [reviewClosed, setReviewClosed] = useState<Set<string>>(
    () => new Set(),
  );
  // Conversation is default-PRESENT on any workspace/session linked to a Plain
  // thread (unlike Review, which is opened on demand) — so the state tracks
  // explicit closes, not opens.
  const [conversationClosed, setConversationClosed] = useState<Set<string>>(
    () => new Set(),
  );
  // The Video (feed web-panel) tab is likewise default-PRESENT on workspaces
  // carrying a web-panel ExternalRef (a linked video, dashboard, …): track explicit closes.
  const [videoClosed, setVideoClosed] = useState<Set<string>>(() => new Set());
  const {
    routeSubagentStack,
    openSubagentPath,
    stackFor,
    openSubagent,
    popSubagent,
    closeSubagentTab,
    nameSubagent,
  } = useSubagentTabs({
    route,
    subagentSelected,
    setActiveViewTab: setActiveViewTabState,
  });
  // Bumped when the per-workspace tab order changes (a drag-drop commit, or a
  // storage push from another tab) so the strip re-derives `workspaceSessions` in
  // the new order. The order itself lives in localStorage (lib/tab-order).
  const [, setTabOrderRev] = useState(0);
  useEffect(() => onTabOrderChanged(() => setTabOrderRev((v) => v + 1)), []);
  const [, setTabSplitRev] = useState(0);
  useEffect(
    () => onTabSplitChanged(() => setTabSplitRev((value) => value + 1)),
    [],
  );
  const [splitDropSide, setSplitDropSide] = useState<TabDropTarget | null>(
    null,
  );
  // One-shot: the session whose Review tab should foreground once it lands, set
  // when opening Review from the sidebar. Survives the session-change reset
  // below (a pulse consumed by the effect next to it), then cleared. (Staging
  // only opens from within the already-current session, so it needs no such
  // pending pulse.)
  const [pendingReviewOpen, setPendingReviewOpen] = useState<string | null>(
    null,
  );
  // Which PR the Review pane should land on. A workspace can carry several
  // (a feature shipped as two PRs, a discovered one), and they each get their
  // own sidebar row — so the row you clicked, not the primary, decides.
  // `seq` re-applies the same PR after you've switched targets by hand.
  //
  // Named loosely on purpose: a sidebar row knows the branch, a `repo#123`
  // chip in prose only the number, and the server can fill the branch in
  // only for PRs its caches cover (lib/pr-focus.ts does the matching).
  /** The workspace it was resolved against, so a later visit to another
   *  workspace can't be retargeted by an older request. */
  const [reviewFocusPr, setReviewFocusPr] = useState<ReviewFocus | null>(null);
  const reviewFocusPrRef = useRef(reviewFocusPr);
  useLayoutEffect(() => {
    reviewFocusPrRef.current = reviewFocusPr;
  });
  // The `seq` the workspace landing effect has already used to pick a session
  // (below). Without it a stale request would keep redirecting every later
  // visit to this workspace's Review.
  const landedFocusSeq = useRef<number | null>(null);
  const takePendingReviewFocus = () => {
    const focus = reviewFocusPrRef.current;
    if (!focus || landedFocusSeq.current === focus.seq) return null;
    landedFocusSeq.current = focus.seq;
    return focus;
  };
  const focusReviewPr = (focus: Omit<ReviewFocus, "seq">) => {
    requestReviewFocus(setReviewFocusPr, focus);
  };
  // Open a PR as a session: the conversation that holds its work, not a
  // Review panel. A session is the unit of work, so every way into a PR (a
  // `repo#123` chip in prose, a sidebar PR row, ⌘K, a `/pr` link, a review
  // ask) asks the server the same question and lands in the same chat with
  // the PR attached. The server picks the session and starts an empty one in
  // the PR's workspace when it has none (openPrApi); the current view stays
  // up meanwhile. Clicks that overlap share one request.
  //
  // Most opens need no request at all: the server names the session that
  // made a PR on the PR itself (`sessionId`), and a live one is the server's
  // own first answer (pickPrSession), so a loaded one opens at once.
  const loadedMaker = (pr: PrTarget): UnifiedSession | undefined => {
    const madeBy =
      pr.sessionId ??
      cachedOpenPrs().find(
        (open) =>
          open.repo === pr.repo &&
          (pr.number !== undefined
            ? open.number === pr.number
            : open.branch === pr.branch),
      )?.sessionId ??
      (pr.number !== undefined
        ? cachedRecentPr(pr.repo, pr.number)?.sessionId
        : undefined);
    return madeBy
      ? sessionsRef.current.find((s) => s.id === madeBy && !s.archived)
      : undefined;
  };
  const openingPrs = useRef(new Map<string, Promise<PrLanding>>());
  const resolvePrSession = (pr: PrTarget): Promise<PrLanding> => {
    const maker = loadedMaker(pr);
    if (maker)
      return Promise.resolve({
        sessionId: maker.id,
        workspaceId: maker.workspaceId ?? undefined,
        pr: { repo: pr.repo, number: pr.number, branch: pr.branch },
      });
    const key = `${pr.repo}\u0000${pr.branch ?? ""}\u0000${pr.number ?? ""}`;
    const pending = openingPrs.current.get(key);
    if (pending) return pending;
    const opening = openPrApi(pr, getCurrentUser())
      .then((opened) => {
        if (opened.session) inject(opened.session, { sticky: true });
        void refreshWorkspaces();
        return opened;
      })
      .finally(() => openingPrs.current.delete(key));
    openingPrs.current.set(key, opening);
    return opening;
  };
  const showPrSession = (
    opened: PrLanding,
    options?: { replace?: boolean },
  ) => {
    setActiveViewTabState(null);
    // The session's workspace can hold several PRs. Review is a tab away,
    // and should open on the one this visit came for.
    if (opened.pr)
      focusReviewPr({ ...opened.pr, workspaceId: opened.workspaceId });
    if (!opened.sessionId) {
      // No session could be started: the workspace's composer starts one.
      if (!opened.workspaceId) return;
      composeInWorkspaceRef.current = opened.workspaceId;
      navigate({ view: "workspace", id: opened.workspaceId }, options);
      return;
    }
    // A workspace remembers the pane it last showed; a PR opens on its chat.
    // The session can sit in another workspace than the PR's (the one that
    // made it), so forget the pane of whichever holds it.
    const session =
      opened.session ??
      sessionsRef.current.find((s) => s.id === opened.sessionId);
    if (opened.workspaceId) saveActiveViewTab(opened.workspaceId, null);
    if (session) saveActiveViewTab(viewTabScope(session), null);
    navigate({ view: "session", id: opened.sessionId }, options);
  };
  // Only an unresolvable PR falls through to the standalone route, which
  // says there is no such PR.
  const openPrSession = (pr: PrTarget, options?: { replace?: boolean }) => {
    resolvePrSession(pr)
      .then((opened) => showPrSession(opened, options))
      .catch(() => {
        if (pr.branch !== undefined)
          navigate(
            { view: "pr", repo: pr.repo, branch: pr.branch, number: pr.number },
            options,
          );
        else if (pr.number !== undefined)
          navigate({ view: "pr", repo: pr.repo, number: pr.number }, options);
      });
  };
  const openPrByRef = (repo: string, number: number) =>
    openPrSession({ repo, number });
  useLayoutEffect(() => {
    openPrRef.current = openPrByRef;
  });
  // One-shot guard consumed by the workspace default-pane seeding effect (set
  // when closing a view tab replaces the workspace URL — see onCloseView).
  const suppressWsSeedRef = useRef(false);
  // One-shot: the workspace a PR chip opened on its composer (no session of
  // its own yet), so the landing effect keeps the composer instead of jumping
  // to another session or seeding Review.
  const composeInWorkspaceRef = useRef<string | null>(null);

  // Set for the render right after opening a workspace from the sidebar or
  // clicking a session tab, so the session it lands on autofocuses its
  // composer (you picked it to type in it). Reset immediately after — a
  // one-shot pulse, not a mode — so sessions opened by any other means don't
  // grab focus.
  const [focusComposerOnOpen, setFocusComposerOnOpen] = useState(false);
  const [sessionComposerPrefills, setSessionComposerPrefills] = useState<
    Record<string, { seq: number; text: string }>
  >({});
  const addToSessionInput = (sessionId: string, text: string) => {
    setSessionComposerPrefills((prev) => ({
      ...prev,
      [sessionId]: { seq: (prev[sessionId]?.seq ?? 0) + 1, text },
    }));
    setFocusComposerOnOpen(true);
    navigate({ view: "session", id: sessionId });
  };
  useEffect(() => {
    if (focusComposerOnOpen) setFocusComposerOnOpen(false);
  }, [focusComposerOnOpen]);

  // The command menu owns its open/query state below App, so toggling it does
  // not reconcile the active route, viewer, and sidebar before the overlay can
  // paint.
  const commandMenuRef = useRef<CommandMenuHandle>(null);
  // The shortcut cheat sheet (⌘/): every chord on one card, over any view.
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  // Open-task count for the Tasks toolbar entry — refreshed on every
  // todos_changed broadcast (the Tasks page, agent tools, or another tab).
  const [taskCount, setTaskCount] = useState(0);
  useEffect(() => {
    let stale = false;
    const load = async () => {
      await (async () => {
        const path = await resolveAnonymousUserPath(
          `${BASE_PATH}/api/todos?user=${encodeURIComponent(getCurrentUser())}`,
        );
        const res = await fetch(path);
        const parsed = todosResponseSchema.safeParse(await res.json());
        if (!stale) setTaskCount(parsed.success ? parsed.data.todos.length : 0);
      })().catch(async () => {});
    };
    void load();
    const unsub = addHandler((msg) => {
      if (msg.type === "todos_changed") void load();
      if (msg.type === "slack_activity") noteSlackActivity(msg.channel);
    });
    return () => {
      stale = true;
      unsub();
    };
  }, [addHandler]);

  return {
    newSessionSeq,
    activeViewTab,
    setActiveViewTabState,
    reviewActive,
    conversationActive,
    videoActive,
    stagingActive,
    assetsActive,
    portalActive,
    desktopActive,
    terminalActive,
    subagentSelected,
    reviewOpen,
    setReviewOpen,
    reviewClosed,
    setReviewClosed,
    conversationClosed,
    setConversationClosed,
    videoClosed,
    setVideoClosed,
    routeSubagentStack,
    openSubagentPath,
    stackFor,
    openSubagent,
    popSubagent,
    closeSubagentTab,
    nameSubagent,
    splitDropSide,
    setSplitDropSide,
    pendingReviewOpen,
    setPendingReviewOpen,
    reviewFocusPr,
    takePendingReviewFocus,
    openPrSession,
    resolvePrSession,
    showPrSession,
    suppressWsSeedRef,
    composeInWorkspaceRef,
    focusComposerOnOpen,
    setFocusComposerOnOpen,
    sessionComposerPrefills,
    setSessionComposerPrefills,
    addToSessionInput,
    commandMenuRef,
    shortcutsOpen,
    setShortcutsOpen,
    taskCount,
  };
}
