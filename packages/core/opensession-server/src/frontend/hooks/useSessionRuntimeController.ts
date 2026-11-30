import {
  use,
  useCallback,
  useEffect,
  useEffectEvent,
  useLayoutEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import { sessionPrTargetKeys } from "../components/session-viewer/runtime-controller";
import { getCurrentUser, useCurrentUser } from "../components/UserPicker";
import {
  fetchPreview,
  fetchPr,
  fetchSessionSubagents,
  promoteSessionApi,
  startPortalRecipeApi,
  type PreviewPortalRecipe,
  type PreviewStatus,
} from "../lib/api";
import { blockingOverlayOpen } from "../lib/blocking-overlay";
import {
  isHiddenForSession,
  onHidesChanged,
  unhideForSession,
} from "../lib/hides";
import { getLane, onLanesChanged } from "../lib/lanes";
import {
  lastPreviewStatus,
  rememberPreviewStatus,
} from "../lib/preview-status-memory";
import type { LiveTurnStore } from "../lib/live-turn-store";
import { isPinned, onPinsChanged, togglePin } from "../lib/pins";
import {
  MERGED_DEPLOY_POLL_MS,
  pollWhileVisible,
  PR_WEBHOOK_FALLBACK_POLL_MS,
} from "../lib/poll";
import { portalTargetFor } from "../lib/portals";
import { clearViewingUnkept, setViewingUnkept } from "../lib/viewing-unkept";
import { NO_TYPING, type TypingPresence } from "../lib/typing";
import {
  PREVIEW_FRAME,
  previewOpenable,
  stagingHref,
} from "../lib/preview-url";
import {
  keptFrameKey,
  preloadKeptFrame,
  viewTabScope,
} from "../lib/kept-frames";
import {
  getSidePanelState,
  opensInSidePanel,
  sidePanelBrowserOf,
  sidePanelKey,
} from "../lib/side-panel-store";
import { claimPreviewAutoOpen } from "../lib/preview-auto-open";
import {
  getPreviewAutoOpenPref,
  onPreviewAutoOpenChanged,
} from "../lib/preview-auto-open-pref";
import { useLinksInBrowserTab } from "../lib/links-in-browser-tab";
// Loaded with every session so the synced value hydrates before Settings opens.
import "../lib/links-in-browser-tab-pref";
import { NavigationContext } from "./useNavigation";
import type { SessionViewerProps } from "../lib/session-viewer-bindings";
import { sessionHasWorkspace } from "../lib/session-workspace";
import { useWorkspaceRecord } from "../lib/workspace-records";
import { ownedBy } from "../lib/sidebar-lanes";
import { copyToClipboard } from "../lib/share-link";
import { matchesShortcut } from "../lib/shortcuts";
import { shouldHandleTranscriptEscape } from "../lib/esc-stop-confirm";
import type {
  SessionPrRef,
  TranscriptEntry,
  UnifiedSession,
} from "../lib/types";
import { toast } from "../ui/toast";
import type { SessionSocketSend } from "./useSessionSocket";
import { useReloadOnFreshDeploy } from "./useStagingDeploy";

interface RuntimeControllerOptions {
  identity: {
    session: UnifiedSession;
    focused: boolean;
    optimisticEmpty: boolean;
    workspaceSessions: UnifiedSession[] | undefined;
    onSetStatus: SessionViewerProps["workspace"]["onSetStatus"];
  };
  run: {
    isRunningLive: boolean;
    isStreaming: boolean;
    safety: UnifiedSession["safety"];
    entries: TranscriptEntry[];
    loading: boolean;
    liveTurnStore: LiveTurnStore;
    forkFrom: { kind: "tip" } | { kind: "message"; messageId: string } | null;
  };
  staging: {
    phonePr: SessionPrRef | undefined;
    show: boolean;
    onClose: (() => void) | undefined;
  };
  socket: { send: SessionSocketSend };
}

type PreviewStatusEffectOptions = {
  showPortal: boolean;
  activePanelOpen: boolean;
  infoPageOpen: boolean;
  sessionId: string;
  worktreeDir: string | null | undefined;
};

/**
 * Whether this session has a PR whose preview deploy to load, and whether
 * that PR is still open (only an open PR's preview is polled). A merged or
 * closed PR keeps its last preview so an open Browser tab stays put.
 */
function stagingPr(
  session: UnifiedSession,
  phonePr: SessionPrRef | undefined,
): "none" | "open" | "merged" | "done" {
  if (!phonePr && !session.prUrl) return "none";
  const state = phonePr
    ? (phonePr.state ??
      (phonePr.source === "primary" ? session.prState : undefined))
    : session.prState;
  return state === "OPEN" ? "open" : state === "MERGED" ? "merged" : "done";
}

export function useSessionRuntimeController({
  identity: {
    session,
    focused,
    optimisticEmpty,
    workspaceSessions,
    onSetStatus,
  },
  run: {
    isRunningLive,
    isStreaming,
    safety,
    entries,
    loading,
    liveTurnStore,
    forkFrom,
  },
  staging: { phonePr, show: showStaging, onClose: onCloseStaging },
  socket: { send },
}: RuntimeControllerOptions) {
  // Bumped on git pushes and matching GitHub webhook events so every mounted PR
  // surface revalidates immediately.
  const [gitRefreshTick, setGitRefreshTick] = useState(0);
  const sessionPrTargetsRef = useRef<Set<string>>(new Set());
  useLayoutEffect(() => {
    sessionPrTargetsRef.current = new Set(
      sessionPrTargetKeys({
        repo: session.repo,
        branch: session.branch,
        attachedRepos: session.attachedRepos,
        prs: session.prs,
      }),
    );
  }, [session.repo, session.branch, session.attachedRepos, session.prs]);
  const [viewers, setViewers] = useState<string[]>([]);
  const [typingPresence, setTypingPresence] =
    useState<TypingPresence>(NO_TYPING);
  // The create run is still preparing this session's worktree (new workspaces
  // announce the session before the slow git work). While true the conversation
  // shows creation progress, and the opening message holds above the composer.
  // Flipped off by the workspace_status event, kept in sync with
  // the sessions poll otherwise.
  const [workspacePreparing, setWorkspacePreparing] = useState(
    !!session.workspacePreparing,
  );
  useEffect(() => {
    setWorkspacePreparing(!!session.workspacePreparing);
  }, [session.workspacePreparing]);

  // Sub-agents the session spawned directly (pi task-tool children /
  // SDK Task agents) — shown in the Agents tab next to workflow runs. Seeded
  // here; the polling effect below (after isBusy exists) keeps them live.
  const [subagents, setSubagents] = useState<
    Awaited<ReturnType<typeof fetchSessionSubagents>>["subagents"]
  >([]);
  useEffect(() => setSubagents([]), [session.id]);

  // Keep the pin star in sync with the store (changes can come from the tab bar
  // or the Home screen) and reset when switching sessions.
  const currentUser = useCurrentUser();
  const [pinned, setPinned] = useState(() => isPinned(session.id));
  useEffect(() => setPinned(isPinned(session.id)), [session.id]);
  useEffect(
    () => onPinsChanged(() => setPinned(isPinned(session.id))),
    [session.id],
  );

  // Claimed into your own sidebar lanes (lib/lanes.ts) — the whole workspace,
  // since that's the unit the sidebar row claims. Lanes live in a module cache
  // like pins, so mirror it into state and re-read on every change.
  const claimSessions = workspaceSessions?.length
    ? workspaceSessions
    : [session];
  const claimIds = claimSessions.map((candidate) => candidate.id).join(",");
  const claimedGlobally = claimSessions.some(
    (candidate) => !!candidate.manualStatus,
  );
  const [claimedLane, setClaimedLane] = useState(false);
  useEffect(() => {
    const read = () =>
      setClaimedLane(claimIds.split(",").some((id) => !!getLane(id)));
    read();
    return onLanesChanged(read);
  }, [claimIds]);
  const claimed = claimedLane || claimedGlobally;
  const hiddenFromSidebar = useSyncExternalStore(
    onHidesChanged,
    () => isHiddenForSession(session),
    () => false,
  );
  // A linked session can be open without belonging to your sidebar: teammate
  // work, automation runs and agent-spawned probes all stay out until claimed.
  // A session you started (or a workspace with one) already renders in your
  // sidebar bands without a lane claim, so it must not offer Add to sidebar.
  // Neither does a workspace you were added to as a collaborator.
  const workspace = useWorkspaceRecord(session.workspaceId ?? null);
  const currentUserKey = currentUser.toLowerCase();
  const naturallyInSidebar =
    !!workspace?.collaborators?.some(
      (collaborator) => collaborator.name.toLowerCase() === currentUserKey,
    ) ||
    claimSessions.some(
      (candidate) =>
        !candidate.spawnedBy &&
        !candidate.automation &&
        ownedBy(candidate, currentUser),
    );
  const canKeepInSidebar =
    !session.archived &&
    !!onSetStatus &&
    (hiddenFromSidebar || (!claimed && !naturallyInSidebar));
  function keepInSidebar() {
    unhideForSession(session);
    if (!claimed && !naturallyInSidebar) onSetStatus?.(claimSessions, "mine");
  }
  // The sidebar offers the add, as a Viewing row for the session you have
  // open, so the focused viewer tells it which session that is.
  const keepLatest = useEffectEvent(keepInSidebar);
  useEffect(() => {
    if (!focused || !canKeepInSidebar) return;
    setViewingUnkept({ session, keep: () => keepLatest() });
    return () => clearViewingUnkept(session.id);
  }, [focused, canKeepInSidebar, session]);
  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if (
        !focused ||
        e.defaultPrevented ||
        !matchesShortcut(e, "session-pin") ||
        blockingOverlayOpen()
      )
        return;
      e.preventDefault();
      togglePin(session.id);
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [focused, session.id]);

  // Switching modes is immediate in the interface. The only slow part is the
  // workspace setup behind it, so code affordances appear now and show their
  // own setup state until the server has cut the branch.
  const [promoting, setPromoting] = useState(false);
  const [promotionReady, setPromotionReady] = useState(false);
  const codeMode = session.mode === "code" || promoting || promotionReady;
  const isAsk = session.mode === "ask" && !codeMode;
  const hasWorkspace = sessionHasWorkspace(session) || codeMode;
  // Everything that only makes sense against a repo: the diff, the Changes
  // tab, the PR strip, the repo switch/attach bar. A repo-less session still
  // has a workspace (terminal, agents, assets run in its scratch dir), so
  // these ride their own flag rather than `hasWorkspace`. Promotion gives a
  // repo-less Ask session the selected/default repo on the server.
  const hasRepoWork = hasWorkspace && (!session.repoLess || codeMode);
  async function handlePromote(onDone?: () => void) {
    if (promoting) return;
    setPromoting(true);
    onDone?.();
    try {
      await promoteSessionApi(session.id);
      setPromotionReady(true);
      setPromoting(false);
    } catch (error) {
      toast(
        error instanceof Error
          ? error.message
          : "Could not switch to code mode",
      );
      setPromoting(false);
    }
  }

  const isBusy = !safety && (isRunningLive || isStreaming);
  // Sub-agent list: fetch on open, then re-poll while the session runs so
  // live task-tool spawns appear/settle. Keyed on isBusy too: a run starting
  // after mount restarts the poll loop, and the flip back to idle lands one
  // final fetch that settles statuses.
  useEffect(() => {
    let stale = false;
    let timer: number | undefined;
    const load = async () => {
      try {
        const data = await fetchSessionSubagents(session.id);
        if (stale) return;
        // Keep the previous array when nothing changed: downstream memos
        // (and the LiveSubagents context feeding every ToolCallBlock)
        // only re-render on real updates, not on every 4s poll tick.
        setSubagents((current) =>
          JSON.stringify(current) === JSON.stringify(data.subagents)
            ? current
            : data.subagents,
        );
        if (data.sessionRunning) timer = window.setTimeout(load, 4000);
      } catch {
        // Transient (auth refresh, reload) — the next poll or session
        // switch retries.
      }
    };
    load();
    return () => {
      stale = true;
      if (timer) window.clearTimeout(timer);
    };
  }, [session.id, isBusy]);

  // Derived, not the raw flag: transcript content or streaming text means the
  // opening run already started, so the worktree is done — this guards against
  // a stale sessions poll re-asserting the flag after the workspace_status
  // event already cleared it.
  const waitingForWorkspace =
    promoting ||
    (workspacePreparing && entries.length === 0 && !liveTurnStore.hasText());
  // A sibling session already owns a ready workspace, so its optimistic shell
  // can show the blank conversation and composer immediately. A genuinely new
  // workspace keeps the setup state until its worktree is ready.
  const settingUpWorkspace = waitingForWorkspace && !optimisticEmpty;

  // Anchor for the agent-working elapsed timer. A run that starts
  // while we're watching anchors to now; opening a session mid-run anchors to
  // the server's journaled run start (runStartedAt — survives switches and
  // refreshes), falling back to the turn's user prompt in the transcript, so
  // the timer shows the run's real age, not time-since-I-opened-the-tab. The
  // ref tracks which case we're in: it stays true until we've observed the
  // session idle.
  const [busySince, setBusySince] = useState<number | null>(null);
  // When the Stop was asked for, so the click can be acknowledged locally at
  // once. The server's isRunning:false only lands after the aborted turn
  // actually unwinds — an abort signal is observed at the next await, so a
  // long bash command, an MCP call or a retrying model request holds it for
  // seconds — and until then this row went on counting up as if the click had
  // never happened. 18% of stops in the audit log are a second stop on the
  // same session within a minute (median 1.9s apart): people clicking again
  // because the first click showed them nothing.
  const [stopRequestedAt, setStopRequestedAt] = useState<number | null>(null);
  const anchorFromTranscript = useRef(session.isRunning);
  useEffect(() => {
    anchorFromTranscript.current = true;
    setBusySince(null);
    setStopRequestedAt(null);
  }, [session.id]);
  useEffect(() => {
    if (!isBusy) {
      anchorFromTranscript.current = false;
      setBusySince(null);
      setStopRequestedAt(null);
      return;
    }
    // The journaled run start is authoritative whenever we have it — for a
    // run that starts while watching it's ~now anyway (App stamps it on the
    // status flip), and mid-run it's the real start even when a stale
    // isRunning=false at mount already flipped the anchor ref.
    if (session.runStartedAt) {
      const timestamp = Date.parse(session.runStartedAt);
      if (Number.isFinite(timestamp)) {
        setBusySince((current) => current ?? timestamp);
        return;
      }
    }
    // Mid-run open: wait for the transcript so we can find the turn's prompt.
    if (anchorFromTranscript.current && loading) return;
    setBusySince((current) => {
      if (current != null) return current;
      if (anchorFromTranscript.current) {
        for (let index = entries.length - 1; index >= 0; index--) {
          if (entries[index].type !== "user") continue;
          const timestamp = new Date(entries[index].timestamp).getTime();
          if (Number.isFinite(timestamp)) return timestamp;
          break;
        }
      }
      return Date.now();
    });
  }, [isBusy, loading, entries, session.runStartedAt]);

  // ⌘. asks to stop the running turn from anywhere in the session. Escape
  // twice stops it too, but only with the composer focused — which is
  // exactly where you are not when you have been reading the transcript.
  //
  // ⌘. lands on the composer's own confirmation. The dialog, and the rule
  // that it goes away when the turn finishes on its own rather than stopping
  // the next one, live there; this only asks for it, through a counter, so
  // there is no second copy of any of that here. (The stop BUTTON stays
  // immediate: pressing it is already deliberate.)
  const [stopRequest, setStopRequest] = useState(0);
  const [escStopRequest, setEscStopRequest] = useState(0);
  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if (!focused || e.defaultPrevented) return;
      if (!isBusy || forkFrom) return;
      if (matchesShortcut(e, "run-stop")) {
        e.preventDefault();
        setStopRequest((count) => count + 1);
        return;
      }
      if (shouldHandleTranscriptEscape(e)) {
        e.preventDefault();
        setEscStopRequest((count) => count + 1);
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [focused, isBusy, forkFrom]);

  // Preview environment for the ⌘O chord — mirrors StagingLink's poll (same
  // relevance gate; the server caches PR details for 30s, so the duplicate
  // fetch stays cheap). Kept here because StagingLink mounts per layout
  // variant, so a window listener inside it would register multiple times.
  const stagingPrState = stagingPr(session, phonePr);
  const [staging, setStaging] = useState<{
    url: string;
    status: string;
    embeddable?: boolean;
    live?: boolean;
    production?: boolean;
    awaitingProduction?: boolean;
  } | null>(null);
  // True once the PR fetch has resolved at least once for this session — lets us
  // tell "staging genuinely absent" from "not loaded yet" (the fetch starts null
  // and fills in async), so the Preview environment view-tab auto-closes only on the former
  // rather than flicker-closing during load.
  const [stagingSettled, setStagingSettled] = useState(false);
  // The PR the loaded preview belongs to. Switching sessions keeps the last
  // one's preview until the new fetch lands, so the auto-open below checks it.
  const stagingPrUrl = phonePr?.url ?? session.prUrl ?? null;
  const [stagingLoadedFor, setStagingLoadedFor] = useState<string | null>(null);
  useEffect(() => {
    setStagingSettled(false);
    if (stagingPrState === "none") {
      setStaging(null);
      setStagingSettled(true);
      return;
    }
    let alive = true;
    const merged = stagingPrState === "merged";
    let stop = () => {};
    const load = (signal?: AbortSignal) =>
      fetchPr(session.id, phonePr?.repo, phonePr?.branch, { signal })
        .then((pullRequest) => {
          if (!alive) return;
          const next = pullRequest?.staging ?? null;
          setStaging(next);
          setStagingLoadedFor(stagingPrUrl);
          setStagingSettled(true);
          // A merged PR's link changes once more, when production carries
          // the merge and the server swaps the preview for the production
          // site. Unless the server says it is waiting on that, it is final.
          if (merged && !next?.awaitingProduction) queueMicrotask(stop);
        })
        .catch(() => {});
    // A closed PR's preview no longer changes: load it once. A merged one
    // polls a little faster, so the handover to production shows soon after
    // the deploy (no PR webhook announces it).
    if (stagingPrState === "done") {
      const ctrl = new AbortController();
      void load(ctrl.signal);
      stop = () => ctrl.abort();
    } else {
      stop = pollWhileVisible(
        load,
        merged ? MERGED_DEPLOY_POLL_MS : PR_WEBHOOK_FALLBACK_POLL_MS,
      );
    }
    return () => {
      alive = false;
      stop();
    };
  }, [
    session.id,
    stagingPrState,
    gitRefreshTick,
    phonePr?.repo,
    phonePr?.branch,
    stagingPrUrl,
  ]);
  const stagingUrl = staging ? stagingHref(staging, session.previewPath) : null;
  // A page open on the preview says "Deploying" while a newer deploy is on
  // its way, and catches up once it lands.
  useReloadOnFreshDeploy(session, gitRefreshTick);
  // The Preview environment pane is a top-strip view-tab now (App owns whether it's
  // foregrounded). Merging or closing the PR keeps its last preview, so the
  // tab stays open. Only when the PR has no preview at all (or the session
  // lost its PR) does the tab close rather than point at nothing.
  useEffect(() => {
    if (showStaging && stagingSettled && !stagingUrl) onCloseStaging?.();
  }, [showStaging, stagingSettled, stagingUrl, onCloseStaging]);

  // With the opt-in on, the first time a PR's preview deploy is up its
  // Browser tab is already waiting in the strip, with the page loading behind
  // it so it is there when the tab is opened. It lands behind whatever is in
  // front, and only once per PR: closing it sticks.
  const navigation = use(NavigationContext);
  // It is a Browser tab, so it never opens with links going to the browser.
  const autoOpenPref = useSyncExternalStore(
    onPreviewAutoOpenChanged,
    getPreviewAutoOpenPref,
  );
  const autoOpenOn = useLinksInBrowserTab() && autoOpenPref;
  const autoOpenReady =
    autoOpenOn &&
    focused &&
    stagingPrState === "open" &&
    !!stagingPrUrl &&
    stagingLoadedFor === stagingPrUrl &&
    !!staging &&
    previewOpenable(staging);
  const autoOpen = useEffectEvent((prUrl: string) => {
    if (!navigation || !staging || !claimPreviewAutoOpen(prUrl)) return;
    // Decided before openStaging, which is what routes the tab there.
    const inPanel = opensInSidePanel("browser");
    navigation.openStaging({ background: true });
    // A deploy that refuses framing shows an Open link instead of a page.
    if (!staging.embeddable) return;
    // The panel's Browser tab shows the preview only when nothing else was
    // handed to it.
    if (inPanel && sidePanelBrowserOf(getSidePanelState(), session.id)) return;
    preloadKeptFrame(
      keptFrameKey(
        inPanel ? "panel" : "staging",
        inPanel ? sidePanelKey(session.id) : viewTabScope(session),
      ),
      { ...PREVIEW_FRAME, url: stagingHref(staging, session.previewPath) },
    );
  });
  useEffect(() => {
    if (autoOpenReady && stagingPrUrl) autoOpen(stagingPrUrl);
  }, [autoOpenReady, stagingPrUrl]);

  // ⌘O opens the PR's preview environment (the Vercel preview StagingLink's globe
  // points at); ⌘G opens its GitHub PR and ⌘⇧G copies that URL instead.
  // Chords without a target (no staging deploy / no PR) fall through to the
  // browser.
  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if (!focused) return;
      const openPr = matchesShortcut(e, "open-pr");
      const copyPr = matchesShortcut(e, "pr-copy-link");
      const openPreview = matchesShortcut(e, "open-preview");
      if (
        e.defaultPrevented ||
        (!openPr && !copyPr && !openPreview) ||
        blockingOverlayOpen()
      )
        return;
      // Same composer exemption as the archive chords above: the composer
      // autofocuses, so an unconditional editable-focus bail would leave
      // these dead almost always. Other inputs keep the guard.
      const target = e.target;
      const editable =
        target instanceof HTMLElement
          ? target.closest(
              "input, textarea, select, [contenteditable='true'], [contenteditable='']",
            )
          : null;
      if (editable && !editable.classList.contains("composer-textarea")) return;
      if (openPr || copyPr) {
        // Primary branch's PR, falling back to the first attached/linked
        // repo PR on multi-repo sessions.
        const prUrl = session.prUrl ?? session.prs?.find((ref) => ref.url)?.url;
        if (!prUrl) return;
        e.preventDefault();
        if (copyPr) {
          copyToClipboard(prUrl, () => toast("Pull request link copied"));
          return;
        }
        window.open(prUrl, "_blank", "noopener");
      } else if (openPreview && staging) {
        e.preventDefault();
        // Match the globe's click semantics: before the first deploy lands
        // the branch alias 404s, so swallow the chord with the same
        // explanatory toast instead of opening a dead link. A rebuild stays
        // openable: the alias serves the previous deploy until the new one
        // lands.
        if (!previewOpenable(staging)) {
          toast(
            `Preview environment is ${staging.status.toLowerCase()}. The link goes live once the first deploy finishes.`,
          );
          return;
        }
        window.open(
          stagingHref(staging, session.previewPath),
          "_blank",
          "noopener",
        );
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [focused, session.prUrl, session.prs, session.previewPath, staging]);

  // Seeded from the session's last known status, so a tab switch draws the
  // header's Portal button at once instead of a request later. Held with its
  // session id: a status never carries over to another session.
  const [preview, setPreview] = useState(() => ({
    sessionId: session.id,
    status: lastPreviewStatus(session.id),
  }));
  const previewStatus =
    preview.sessionId === session.id
      ? preview.status
      : lastPreviewStatus(session.id);
  const sessionId = session.id;
  const setPreviewStatus = useCallback(
    (status: PreviewStatus | null) => {
      rememberPreviewStatus(sessionId, status);
      setPreview({ sessionId, status });
    },
    [sessionId],
  );
  // The recipe the header's play button is starting, until its Portal opens.
  const [launchingPortal, setLaunchingPortal] = useState<string | null>(null);
  useEffect(() => {
    setLaunchingPortal(null);
  }, [session.id]);
  async function startDeclaredPortal(recipe: PreviewPortalRecipe) {
    if (!recipe.command) {
      if (!recipe.skill) throw new Error("This Portal has no start command.");
      send({
        type: "prompt",
        sessionId: session.id,
        user: getCurrentUser(),
        content: `Use the $${recipe.skill} skill to start the “${recipe.name}” Portal, then verify it is ready.`,
      });
      return;
    }
    setPreviewStatus(await startPortalRecipeApi(session.id, recipe.id));
  }
  // Services with a route we can open: what the panel's tab strip reports
  // beside Portals, so the count is the openable ones rather than every port
  // the repository declares.
  const livePortals = (previewStatus?.services ?? []).filter((service) =>
    portalTargetFor(session.id, service),
  ).length;
  return {
    agents: {
      subagents,
      currentUser,
      pinned,
      canKeepInSidebar,
      keepInSidebar,
      promoting,
      codeMode,
      isAsk,
      hasWorkspace,
      hasRepoWork,
      handlePromote,
    },
    presence: {
      gitRefreshTick,
      setGitRefreshTick,
      sessionPrTargetsRef,
      viewers,
      setViewers,
      typingPresence,
      setTypingPresence,
      workspacePreparing,
      setWorkspacePreparing,
    },
    run: {
      isBusy,
      busySince,
      stopRequestedAt,
      setStopRequestedAt,
      stopRequest,
      escStopRequest,
      waitingForWorkspace,
      settingUpWorkspace,
    },
    staging: { deployment: staging, url: stagingUrl },
    preview: {
      status: previewStatus,
      setStatus: setPreviewStatus,
      startDeclaredPortal,
      livePortals,
      launchingPortal,
      portalLaunch: {
        start: startDeclaredPortal,
        launching: launchingPortal,
        setLaunching: setLaunchingPortal,
      },
    },
  };
}

export function useSessionPreviewStatusEffect(
  preview: ReturnType<typeof useSessionRuntimeController>["preview"],
  {
    showPortal,
    activePanelOpen,
    infoPageOpen,
    sessionId,
    worktreeDir,
  }: PreviewStatusEffectOptions,
) {
  const setPreviewStatus = useEffectEvent((status: PreviewStatus) => {
    preview.setStatus(status);
  });
  const launching = preview.launchingPortal != null;
  // One read when the session opens, so the header knows which Portals the
  // repository declares. The route never wakes a Sandbox.
  useEffect(() => {
    if (!worktreeDir) return;
    const controller = new AbortController();
    fetchPreview(sessionId, controller.signal)
      .then((status) => setPreviewStatus(status))
      .catch(() => {});
    return () => controller.abort();
  }, [sessionId, worktreeDir]);
  // Keep status warm while the portal browser is up, while the header's play
  // button waits for the Portal it started, and while the workspace panel is
  // open. Its bottom bar counts live portals and its portals page
  // lists them. Status requests also renew the authenticated Caddy routes for
  // remote sandbox services.
  useEffect(() => {
    if (
      (!showPortal && !activePanelOpen && !infoPageOpen && !launching) ||
      !worktreeDir
    )
      return;
    let alive = true;
    const load = (signal?: AbortSignal) =>
      fetchPreview(sessionId, signal)
        .then((status) => {
          if (alive) setPreviewStatus(status);
        })
        .catch(() => {});
    const stop = pollWhileVisible(load, 3000);
    return () => {
      alive = false;
      stop();
    };
  }, [
    showPortal,
    activePanelOpen,
    infoPageOpen,
    launching,
    sessionId,
    worktreeDir,
  ]);
}
