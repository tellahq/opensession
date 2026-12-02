import * as stylex from "@stylexjs/stylex";
import {
  blur,
  color,
  controlHeight,
  corner,
  layer,
  leading,
  media,
  motion,
  opacity,
  radius,
  space,
  stroke,
  text,
  tint,
  weight,
} from "../ui/tokens.stylex";
import {
  summaryCard,
  workspaceColor,
  wsCardMarker,
  wsFrameMarker,
  wsGroupMarker,
} from "../lib/workspace.stylex";
import type { TabStripPlacement } from "../lib/split-tabs";
import {
  useEffect,
  useEffectEvent,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import {
  cancelPrReviewApi,
  fetchCommit,
  setSessionReviewerApi,
  sessionAssetPreviewUrl,
  triggerPrActionApi,
  type CommitDetails,
  type WorkspaceCommit,
  type WorkspaceMediaItem,
} from "../lib/api";
import {
  useSessionAssetsResource,
  useSessionDiffResource,
  useSessionGitResource,
  useSessionPrDiffResource,
  useSessionPrResource,
  useWorkspaceOverviewResource,
} from "../hooks/useApiResources";
import { useSessionPendingCreation } from "../hooks/useSessionPendingCreation";
import { useDrawsNothing } from "../hooks/useDrawsNothing";
import { PatchDiffs, PatchFileDiff } from "./DeferredDiff";
import { patchFileNames } from "../lib/patch-file-names";
import { assetPreviewKind, isVisualAsset } from "../lib/asset-preview";
import { useAssetViewMode } from "../lib/asset-view-mode";
import { AssetViewToggle } from "./AssetViewToggle";
import { useResolvedTheme } from "./CodeHighlight";
import { openLightbox } from "../lib/media-lightbox";
import { fullTime } from "../lib/time";
import { commitPrompt } from "../lib/commit-prompt";
import { errorMessage } from "../lib/error-message";
import { AGENT_NAME, GITHUB_BOT_LOGINS } from "../lib/brand";
import { sessionHasConnectedPr } from "../lib/session-prs";
import { getCurrentUser } from "./UserPicker";
import { PR_WEBHOOK_FALLBACK_POLL_MS } from "../lib/poll";
import { PrStatusBar } from "./PrStatusBar";
import { StagingLink } from "./StagingLink";
import { WorkspaceSummaryBrowser } from "./WorkspaceSummaryBrowser";
import type { PanelBrowserFrame } from "../lib/panel-browser-frame";
import { UserAvatar } from "./UserAvatar";
import {
  useWorkspaceCollaborators,
  WorkspaceSummaryCollaborators,
} from "./WorkspaceCollaborators";
import {
  WorkspaceSummaryAdd,
  WorkspaceSummaryAddRow,
} from "./WorkspaceSummaryAdd";
import { usePeople, useReviewTeams } from "../lib/people";
import { type ReviewLine, reviewLines } from "../lib/review-lines";
import { Popover } from "../ui/popover";
import { Button } from "../ui/button";
import { WorkspaceSummaryRow } from "./WorkspaceSummaryRow";
import { MediaButton } from "../ui/media-button";
import { Menu } from "../ui/menu";
import { Tooltip } from "../ui/tooltip";
import { cn } from "../ui/cn";
import type {
  PrCommit,
  PrDetails,
  PrReviewer,
  UnifiedSession,
  WSClientMessage,
} from "../lib/types";
import {
  type TextTone,
  toneText,
  wsSummary,
} from "../lib/workspace-summary-classes";
import { sx } from "../ui/sx";
import {
  WS_SUMMARY_OPEN_EVENT,
  WS_SUMMARY_OPEN_KEY,
  workspaceSummaryCanStand,
  workspaceSummaryOpen,
  workspaceSummaryShouldDismissAfterRouting,
  workspaceSummarySideOffset,
} from "../lib/workspace-summary-open";
import {
  IconChevronDown,
  IconChevronRight,
  IconClock,
  IconFile,
  IconGitCommit,
  IconListCircles,
  IconPlay,
  IconPlayRectangle,
  IconRobot,
  IconStack,
} from "./icons";
import { InlineAlert } from "../ui/state";

/**
 * The session header's compact stand-in for the right Workspace panel: one
 * floating card carrying what that panel carries, in four bands.
 *
 * 1. The pull request and its current action, unlabelled at the top.
 * 2. Review findings and the people asked to review.
 * 3. Changes, including the diff size and anything still uncommitted.
 * 4. Assets, the session's own files.
 *
 * Why it exists: the Workspace panel is a third of the pane, so the only way
 * to check "did the checks pass / is there a conflict / is anything still
 * running" was to give up that much of the transcript. The header already
 * carries a one-line PR strip, but a single headline cannot say more than one
 * thing at a time. This is the rest of that headline, on demand, over the
 * pane's own gutter, so both side columns can stay shut and the reading column
 * stays wide.
 *
 * What it deliberately does NOT hold: the repo and the branch. They were the
 * two rows that never changed while you worked, and a summary is for what
 * moves. Both are on the session header a few pixels above, and the branch is
 * in the panel's Info section.
 *
 * The PR block is `PrStatusBar` in its `summary` variant rather than rows of
 * this file's own. Everything behind a merge button (headline derivation, the
 * stack merge plan, confirm-then-merge, the ask-the-session paths) belongs to
 * that component, and re-deriving it here would be a second thing that can be
 * wrong about whether a merge is in flight. It replaced hand-written checks,
 * conflict, ahead and behind rows that could report a state without being able
 * to do anything about it.
 *
 * On a pane too narrow to hold both, the card stands down rather than cover
 * the transcript it is summarising. The trigger stays where it is and still
 * opens it, as an overlay that leaves on the next click outside. What a narrow
 * pane cannot do is keep it up on its own. The pinned preference is untouched
 * by any of that, so widening the window brings the card back.
 *
 * Data is fetched only while the card is open, which is what keeps the polls
 * off every session that merely has the header. What is left to fetch here is
 * small: the PR's own line stats feed the diff row, because that number rides
 * along with the PR fetch where a worktree diff would be a second, much
 * heavier request for the same two integers. With no PR (or no branch yet) it
 * falls back to the worktree diff.
 */

interface Props {
  session: UnifiedSession;
  /**
   * What the card aligns its right edge to: the header's actions row, not the
   * trigger. Anchoring to the trigger left it hanging off the middle of the
   * cluster with the panel toggle poking out beside it; against the row it
   * lands flush with the chrome's own right edge, which is where a summary of
   * the right-hand panel belongs.
   */
  anchor?: React.RefObject<HTMLElement | null>;
  /** Open the right panel on a page. */
  onOpenPanelTab: (tab: "info" | "changes") => void;
  /** Open the Review tab (PR + its checks). */
  onOpenPr: () => void;
  /** Open another layer of the stack on its own PR page. */
  onOpenStackPr?: (repo: string, branch: string) => void;
  onOpenChecks: () => void;
  /** Preview one asset over the session without leaving the summary. */
  onOpenAsset?: (path: string) => void;
  /** Open the full Assets tab (the Assets list's deliberate destination). */
  onOpenAssets?: () => void;
  /** Open the live Auto-fix session created from a review finding. */
  onOpenSession?: (id: string, created?: UnifiedSession | null) => void;
  /** Archive through the owning viewer, so it can select the neighbouring
   *  sidebar row. Offered by the PR block once the work has landed. */
  onArchive?: () => void;
  /**
   * The teammate this session's review was handed to, if anyone. Open
   * Session's own request is different from the reviewers on the pull request,
   * but the summary only shows either kind after a PR is connected.
   *
   * The workspace's request may live on a sibling session, so the viewer
   * resolves it (see `effectiveReview`) and hands the answer down.
   */
  reviewRequest?: UnifiedSession["reviewRequest"] | null;
  /** The sibling session that owns `reviewRequest`, when it is not `session`. */
  reviewRequestSessionId?: string;
  /** Mirror a reviewer change into the app-level session list immediately. */
  onReviewChange?: (
    sessionId: string,
    request: NonNullable<UnifiedSession["reviewRequest"]> | null,
  ) => void;
  /** Workspace-wide GitHub requests, including requests held by a sibling session. */
  prReviewRequested?: string[];
  /** The side panel's Browser page, previewed while the panel is not
   *  showing it, and how to open it there. */
  browser?: { frame: PanelBrowserFrame; onOpen: () => void } | null;
  /** Live run state, so the PR block refetches the moment a turn ends. */
  running?: boolean;
  /** The worktree is not ready yet, so worktree and PR status stay quiet. */
  workspacePreparing?: boolean;
  /** Prompt the session (Commit) via WS `prompt`. Absent while disconnected. */
  send?: (msg: WSClientMessage) => void;
  /** Bumped when a webhook or an auto-push reports workspace activity. */
  refreshTick?: number;
  /** Lets the session column make room for the floating card while it is open. */
  onOpenChange?: (open: boolean) => void;
  /** The desktop tab strip sits between the header anchor and the transcript. */
  tabStripVisible?: TabStripPlacement;
  /** Height of the goal/loop banner strip under the header, 0 when absent. */
  bannerHeight?: number;
  /** Review starts with the card shut and opens it below its own toolbar. */
  reviewMode?: boolean;
  /** Keep a pinned card visible while its Changes side panel is open. */
  forceOpen?: boolean;
  /** Open only on request, without changing the standing-card preference. */
  forcePopover?: boolean;
  /** Render the same quiet rows inside the phone Workspace page. */
  embedded?: boolean;
  /** Leave out Collaborators, where the page around it already shows the
   *  workspace's people (a thread opened in the coordinator's panel). */
  hideCollaborators?: boolean;
  /** Media already visible in the live transcript, before the overview catches up. */
  liveMedia?: WorkspaceMediaItem[];
  /**
   * Whether the pane is wide enough for the card to hang beside the reading
   * column instead of over it. Below that width the card no longer stands open
   * on its own: it opens from the trigger as an ordinary overlay, and the
   * pinned preference is left alone.
   */
  hasRoom?: boolean;
  /**
   * Draw the card's own header button. The new layout leaves it out: the
   * docked side panel's Show as card writes the same preference this card
   * follows.
   */
  ownTrigger?: boolean;
}

/**
 * One identity per reviewer, merged across the two ways a review lands on
 * someone. Human identities are collected under one labelled band; bots and
 * teams keep their own status rows.
 *
 * The pull request has reviewers, and Open Session has its own "please review
 * this" pointed at a teammate. They are not alternatives: the picker mirrors
 * its picks into GitHub's reviewer list, so the same person arrives from both
 * sides, once as a login and once as a name. Rendered as two lists that reads
 * as "johnnylinsf · Awaiting review" directly above "Johnny · Review asked",
 * which is one person, one fact, and two rows saying it differently.
 *
 * So: one row per person. GitHub's state wins when they have actually
 * submitted something, because "Approved" says more than "we asked"; the
 * request supplies the state otherwise, and the name, which is what a
 * teammate is called here.
 *
 * GitHub also lists a person twice when they answer a request they were
 * already on, so the latest state wins per login before any of this.
 */
const REVIEWERS_SHOWN = 4;

type OpenCommitDetails =
  | { sha: string; status: "loading" }
  | { sha: string; status: "ready"; details: CommitDetails }
  | { sha: string; status: "unavailable" };

type CommitRowTarget =
  | { kind: "workspace"; commit: WorkspaceCommit }
  | { kind: "pr"; commit: PrCommit };

type SummaryChangeFile = {
  key: string;
  path: string;
  additions: number;
  deletions: number;
  /** The patch carrying this file's diff, when one does. */
  patch?: string;
};

const pulse = stylex.keyframes({ "50%": { opacity: 0.5 } });

function reviewTone(line: ReviewLine) {
  return toneText[line.tone];
}

function ReviewerAvatar({ reviewer }: { reviewer: ReviewLine }) {
  if (reviewer.team)
    return <IconStack size={20} {...stylex.props(styles.teamGlyph)} />;
  return (
    <UserAvatar
      name={reviewer.name}
      login={reviewer.login}
      size={16}
      edge={false}
    />
  );
}

/** How many assets the card lists before it defers to the Assets tab. The card
 *  scrolls, so this is about the list staying a summary rather than about the
 *  height it would take. */
const ASSETS_SHOWN = 6;

/** How many screenshots the strip carries. It scrolls, so this is about how
 *  many pictures the card is willing to load, not about the room it has. */
const ASSET_FRAMES_SHOWN = 6;
const NO_LIVE_MEDIA: WorkspaceMediaItem[] = [];

/** Shift rather than flip along the header row; see the Popup below. */
const KEEP_ALIGNMENT = { align: "shift" } as const;

export function WorkspaceSummary({
  session,
  anchor,
  onOpenChange,
  tabStripVisible,
  bannerHeight = 0,
  reviewMode = false,
  forceOpen = false,
  forcePopover = false,
  hasRoom = true,
  ownTrigger = true,
  ...body
}: Props) {
  /** The standing preference: whether this person keeps the card up. */
  const [pinned, setPinned] = useState(workspaceSummaryOpen);
  const pinnedRef = useRef(pinned);
  useLayoutEffect(() => {
    pinnedRef.current = pinned;
  });
  /** A card opened by hand on a pane too narrow to keep one. Held apart from
   *  the preference so an overlay opened here does not become the setting
   *  every wider window inherits, and dismissing it does not un-pin the card
   *  set there. */
  const [transient, setTransient] = useState(false);
  // Files needs the whole canvas, even when there is room for a standing card.
  const canStand =
    !forcePopover && (forceOpen || workspaceSummaryCanStand(hasRoom));
  // Mode decides which of the two answers at render rather than in an effect.
  // An effect would paint one frame of a card the pane should not hold.
  const open = canStand ? pinned : transient;
  const workspaceKey = session.workspaceId || session.id;
  const previousWorkspaceKey = useRef(workspaceKey);
  /** Whether the card open on screen is one this person just opened, as
   *  opposed to one that was already pinned open when the pane mounted. Only
   *  the first kind may take focus. */
  const openedByPerson = useRef(false);
  /** The conversation column the card hangs in. The card stays inside it, so
   *  it never reaches over a page open in the side panel: a framed page can
   *  paint above the card once it loads. */
  const [column, setColumn] = useState<Element | null>(null);
  const findColumn = (trigger: HTMLElement | null) => {
    if (trigger) setColumn(trigger.closest(".detail-pane"));
  };
  // Without a trigger of its own, the row the card hangs from is in the same
  // column.
  useLayoutEffect(() => {
    if (!ownTrigger)
      setColumn(anchor?.current?.closest(".detail-pane") ?? null);
  }, [ownTrigger, anchor]);
  /** The card's rows. Every section stands down when it has nothing to say,
   *  so a session with no PR, changes, reviewers or files (a support triage
   *  that only filed an issue) leaves none. The card then draws nothing
   *  rather than an empty frame, and stays open for the first row to land. */
  const [content, setContent] = useState<HTMLDivElement | null>(null);
  const drawsNothing = useDrawsNothing(content);
  // One report of what is actually on screen, so the viewer's copy follows
  // every route in: the preference changing in another tab, the person opening
  // the card by hand, the pane narrowing under it.
  useEffect(() => {
    onOpenChange?.(open);
  }, [onOpenChange, open]);
  useEffect(() => () => onOpenChange?.(false), [onOpenChange]);
  // Back at a width that holds the card, the hand-opened overlay has done its
  // job: the preference takes over, and narrowing again starts shut rather
  // than reviving an overlay from two resizes ago.
  useEffect(() => {
    if (canStand) setTransient(false);
  }, [canStand]);
  useEffect(() => {
    const syncOpen = () => {
      const nextOpen = workspaceSummaryOpen();
      if (nextOpen === pinnedRef.current) return;
      pinnedRef.current = nextOpen;
      setPinned(nextOpen);
    };
    const syncStorage = (event: StorageEvent) => {
      if (event.key === WS_SUMMARY_OPEN_KEY) syncOpen();
    };
    window.addEventListener(WS_SUMMARY_OPEN_EVENT, syncOpen);
    window.addEventListener("storage", syncStorage);
    return () => {
      window.removeEventListener(WS_SUMMARY_OPEN_EVENT, syncOpen);
      window.removeEventListener("storage", syncStorage);
    };
  }, []);
  useEffect(() => {
    if (previousWorkspaceKey.current === workspaceKey) return;
    previousWorkspaceKey.current = workspaceKey;
    const nextOpen = workspaceSummaryOpen();
    if (nextOpen === pinnedRef.current) return;
    pinnedRef.current = nextOpen;
    setPinned(nextOpen);
  }, [workspaceKey]);
  function changeOpen(nextOpen: boolean) {
    openedByPerson.current = nextOpen;
    if (!canStand) {
      // On screen now, and nowhere else: a narrow pane opens the card without
      // writing the preference every other window reads.
      setTransient(nextOpen);
      return;
    }
    pinnedRef.current = nextOpen;
    setPinned(nextOpen);
    localStorage.setItem(WS_SUMMARY_OPEN_KEY, String(nextOpen));
    window.dispatchEvent(new Event(WS_SUMMARY_OPEN_EVENT));
  }
  function dismissAfterRouting() {
    if (workspaceSummaryShouldDismissAfterRouting(canStand)) changeOpen(false);
  }
  return (
    <Popover.Root
      open={open}
      onOpenChange={(nextOpen, details) => {
        // This is a pinned workspace view, not a transient menu. Keep it open
        // while the person works elsewhere in the pane or changes workspace.
        // Escape belongs to the surface behind a pinned card, but dismisses
        // the explicitly requested Files popover.
        // Only while the pane can hold it: overlaying a narrow one, it behaves
        // like any other popup and leaves on the first click outside.
        if (
          !nextOpen &&
          ((details.reason === "escape-key" && !forcePopover) ||
            (canStand &&
              (details.reason === "outside-press" ||
                details.reason === "focus-out")))
        )
          return;
        changeOpen(nextOpen);
      }}
    >
      {ownTrigger && (
        <Tooltip label="Workspace summary">
          <Popover.Trigger
            ref={findColumn}
            // The header's icon button. Open, it keeps Button's lit wash, so
            // the card and its trigger stay visibly one object.
            render={
              <Button
                variant="ghost"
                icon={<IconListCircles size={20} />}
                aria-label="Workspace summary"
              />
            }
          />
        </Tooltip>
      )}
      <Popover.Popup
        side="bottom"
        align="end"
        anchor={anchor}
        // Keep the floating layer inside the header actions it follows. The
        // right panel changes the chat pane's width on every pointer move;
        // portaling to body leaves anchor tracking a frame behind, while this
        // ancestor moves the card and the chat edge in the same layout pass.
        portalContainer={anchor}
        positionMethod="absolute"
        // The summary stays above sticky workspace chrome, but reserves the
        // final z-index step for hover previews opened from inside the card.
        positionerXstyle={styles.positioner}
        // Pull past the header action row's 16px inset to leave a consistent
        // 12px edge gutter. Its quiet shadow does not need more clearance.
        alignOffset={-4}
        collisionPadding={12}
        collisionBoundary={column ?? undefined}
        // Hold the card to the row's right end. Its edge sits exactly on the
        // 12px gutter, and Base UI's alignment flip tests a pixel more, so
        // once the row grew wider than the card (a "Fixing" pill joining it)
        // the flip moved the card to the row's left end instead.
        collisionAvoidance={KEEP_ALIGNMENT}
        // The card hangs 12px below whatever chrome it clears, in both
        // positions: the same gutter it keeps at the window's right edge, so
        // it reads as inset into a corner. Offsets are measured from the
        // actions row the card anchors to, whose box ends 8px above the
        // header's own bottom edge and 37px above the tab strip's: 8 + 12
        // with no strip, 37 + 12 with one.
        sideOffset={workspaceSummarySideOffset(
          // Only a band sits between the header and the card.
          tabStripVisible === "band",
          bannerHeight,
        )}
        elevation="sm"
        // A menu's hairline is right for a strip of rows; on 300px of quiet
        // text it reads as a box drawn around them rather than the card's own
        // edge. Softened so the corner is what you see.
        ring="soft"
        xstyle={[
          wsSummary.card,
          wsSummary.cardGlass,
          styles.cardCorner,
          drawsNothing && styles.invisible,
        ]}
        // Take focus when someone opens the card, so the keyboard reaches its
        // controls. Not when it merely mounts already-open: the card is
        // pinned across sessions, and opening a session would otherwise land
        // focus on a row in here instead of the composer.
        initialFocus={() => openedByPerson.current}
      >
        {/* Mounted only while open. This keeps its data fetches off sessions
				    whose summary is closed. */}
        <WorkspaceSummaryBody
          session={session}
          {...body}
          // The page leaves with the card, not after its fade: it is laid
          // over the card rather than inside it.
          browser={open ? body.browser : null}
          reviewMode={reviewMode}
          close={dismissAfterRouting}
          contentRef={setContent}
        />
      </Popover.Popup>
    </Popover.Root>
  );
}

export function WorkspaceSummaryBody({
  session,
  onOpenPanelTab,
  onOpenPr,
  onOpenStackPr,
  onOpenChecks,
  onOpenAsset,
  onOpenAssets,
  onOpenSession,
  onArchive,
  reviewRequest,
  reviewRequestSessionId,
  onReviewChange,
  prReviewRequested,
  browser,
  running,
  workspacePreparing,
  send,
  refreshTick,
  close,
  embedded = false,
  hideCollaborators = false,
  reviewMode = false,
  liveMedia = NO_LIVE_MEDIA,
  prGroupRef,
  contentRef,
}: Omit<Props, "anchor" | "onOpenChange" | "tabStripVisible"> & {
  close: () => void;
  /** The element holding every row, for a host that hides its frame when
   *  none render. */
  contentRef?: React.Ref<HTMLDivElement>;
  /**
   * Pins the PR band to the top of the surrounding scroller, so the merge
   * action stays in reach while the content below it scrolls. The host owns
   * the scroller and gets the band's box to offset its own sticky chrome.
   */
  prGroupRef?: React.Ref<HTMLDivElement>;
}) {
  // Pictures or rows. One preference, shared with the Workspace panel's own
  // Assets section, so the same folder is not drawn two ways in one window.
  const [assetView, setAssetView] = useAssetViewMode();
  // One "Changes" row. Open, it lists the changed files, or the commits when
  // there is no file diff to show.
  const [workOpen, setWorkOpen] = useState(false);
  const [openCommit, setOpenCommit] = useState<OpenCommitDetails | null>(null);
  const diffTheme = useResolvedTheme();
  // `session` follows the session-list poll; the viewer's explicit value follows
  // the workspace_status socket event and wins when it is available.
  const workspaceIsPreparing =
    workspacePreparing ?? Boolean(session.workspacePreparing);
  // A new tab's id is unknown to the server until its create lands.
  const pendingCreation = useSessionPendingCreation();
  const prResource = useSessionPrResource(
    session.id,
    session.repo || undefined,
    undefined,
    {
      enabled: !workspaceIsPreparing && !pendingCreation,
      refreshInterval: PR_WEBHOOK_FALLBACK_POLL_MS,
      revision: refreshTick,
    },
  );
  const gitResource = useSessionGitResource(
    session.id,
    session.repo || undefined,
    {
      enabled: !workspaceIsPreparing && !pendingCreation,
      refreshInterval: PR_WEBHOOK_FALLBACK_POLL_MS,
      revision: refreshTick,
    },
  );
  const assetsResource = useSessionAssetsResource(session.id, {
    revision: refreshTick,
  });
  const overviewResource = useWorkspaceOverviewResource(
    session.workspaceId || `sessions:${session.id}`,
    session.workspaceId || null,
    [
      {
        id: session.id,
        title: session.title,
        createdAt: session.createdAt || "",
        lastActivity: session.lastActivity,
      },
    ],
    { revision: `${session.lastActivity || ""}\0${refreshTick || 0}` },
  );
  // A PR already carries line totals, so only fetch the much larger worktree
  // patch when there is no PR (or its revalidation failed without stale data).
  const diffResource = useSessionDiffResource(session.id, {
    enabled:
      !workspaceIsPreparing &&
      (prResource.data === null || Boolean(prResource.error)),
    refreshInterval: PR_WEBHOOK_FALLBACK_POLL_MS,
    revision: refreshTick,
  });
  const pr = prResource.data ?? null;
  // File names come with the PR summary. Its much larger patch waits until the
  // person opens Changes, when it can power the per-file hover previews.
  const prDiffResource = useSessionPrDiffResource(
    session.id,
    session.repo || undefined,
    undefined,
    {
      enabled: (workOpen || Boolean(openCommit)) && Boolean(pr),
      revision: `${pr?.headRefOid || ""}\0${refreshTick || 0}`,
    },
  );
  const hasConnectedPr = sessionHasConnectedPr(session);
  const git = gitResource.data ?? null;
  const assets = assetsResource.data ?? [];
  const commits = overviewResource.data?.commits ?? [];
  const prCommits = pr?.commits ?? [];
  const commitCount = prCommits.length || commits.length;
  const hasCommitDetails = commitCount > 0;
  const media = (() => {
    const seen = new Set<string>();
    return [...liveMedia, ...(overviewResource.data?.media ?? [])].filter(
      (item) => {
        const key = `${item.kind}\0${item.src}\0${item.sessionId}`;
        if (seen.has(key)) return false;
        seen.add(key);
        return true;
      },
    );
  })();
  const diff =
    diffResource.data?.repos.reduce(
      (sum, repo) => ({
        additions: sum.additions + (repo.diff.totalAdditions || 0),
        deletions: sum.deletions + (repo.diff.totalDeletions || 0),
        files: sum.files + (repo.diff.files?.length || 0),
      }),
      { additions: 0, deletions: 0, files: 0 },
    ) ?? null;
  const [prompted, setPrompted] = useState(false);
  const [selectedReview, setSelectedReview] = useState(reviewRequest ?? null);
  const [reviewError, setReviewError] = useState<string | null>(null);
  const [reviewBusy, setReviewBusy] = useState(false);
  const [reviewStarting, setReviewStarting] = useState(false);
  const [reviewCancelling, setReviewCancelling] = useState(false);
  const [fixBusy, setFixBusy] = useState(false);
  const [fixError, setFixError] = useState<string | null>(null);
  const syncReviewRequest = useEffectEvent(() => {
    setSelectedReview(reviewRequest ?? null);
    setReviewError(null);
  });
  useEffect(() => {
    syncReviewRequest();
  }, [reviewRequest?.to, reviewRequest?.at, reviewRequest?.accepted?.at]);

  const additions = pr ? pr.additions : (diff?.additions ?? 0);
  const deletions = pr ? pr.deletions : (diff?.deletions ?? 0);
  const changedFiles = pr ? pr.changedFiles : (diff?.files ?? 0);
  const dirty = git?.uncommittedFiles ?? 0;
  // A shared checkout can have different local and remote commit hashes after
  // a cherry-pick even when their files are identical. Once provenance names
  // the session's commits, that branch diff is a duplicate rather than another
  // state to show. Keep a real PR or feature-branch diff unchanged.
  const showDiffChanges =
    changedFiles > 0 && !(git?.sharedCheckout && commits.length > 0);
  const changeFiles = (() => {
    if (pr) {
      const patchIsCurrent =
        !pr.headRefOid || prDiffResource.data?.headRefOid === pr.headRefOid;
      const patch = patchIsCurrent ? prDiffResource.data?.patch || "" : "";
      const inPatch = patchFileNames(patch);
      return (pr.files ?? []).map((file) => ({
        key: file.path,
        path: file.path,
        additions: file.additions,
        deletions: file.deletions,
        patch: inPatch.has(file.path) ? patch : undefined,
      }));
    }

    const files: SummaryChangeFile[] = [];
    for (const repo of diffResource.data?.repos ?? []) {
      const inPatch = patchFileNames(repo.diff.rawPatch);
      for (const file of repo.diff.files) {
        files.push({
          key: `${repo.repo}\0${file.path}`,
          path: file.path,
          additions: file.additions,
          deletions: file.deletions,
          patch: inPatch.has(file.path) ? repo.diff.rawPatch : undefined,
        });
      }
    }
    return files;
  })();

  /** Route somewhere else and get out of the way. A card that stayed open
   *  over the thing it just opened would have to be dismissed by hand. */
  function go(open?: () => void) {
    close();
    open?.();
  }

  /** Lift one file over the session. The full Assets tab is a deliberate
   *  follow-up from that preview, not the thumbnail's default destination. */
  function openAsset(path: string) {
    if (onOpenAsset) {
      onOpenAsset(path);
      return;
    }
    go(onOpenAssets);
  }

  function openUncommittedChanges() {
    onOpenPanelTab("changes");
  }

  function askCommit() {
    if (!send) return;
    send({
      type: "prompt",
      sessionId: session.id,
      user: getCurrentUser(),
      content: commitPrompt(dirty, git?.sharedCheckout, git?.uncommittedPaths),
    });
    setPrompted(true);
    setTimeout(() => setPrompted(false), 4000);
  }

  // The roster arrives async and the name lookup below reads it, so subscribe
  // here or a reviewer stays a bare person key until something else happens to
  // re-render the card.
  const people = usePeople();
  const reviewTeams = useReviewTeams();
  const collaboratorState = useWorkspaceCollaborators(
    session.workspaceId || null,
    session.id,
  );
  const reviewers = reviewLines(
    pr,
    selectedReview,
    prReviewRequested,
    reviewTeams,
  );
  const osReview = pr?.osReview;
  const osReviewActive = Boolean(pr?.reviewActive || reviewStarting);
  const showOsReview = osReviewActive || Boolean(osReview);
  const canRerunOsReview = pr?.state === "OPEN" && Boolean(osReview?.stale);
  const canFixOsReview =
    pr?.state === "OPEN" &&
    Boolean(osReview) &&
    !osReview?.stale &&
    Boolean(osReview?.findings);
  let osReviewState = "Not reviewed yet";
  if (osReviewActive) osReviewState = "Reviewing…";
  else if (pr?.state === "MERGED") osReviewState = "Merged";
  else if (pr?.state === "CLOSED") osReviewState = "Closed";
  else if (osReview?.stale) osReviewState = "New commits since review";
  else if (osReview?.findings)
    osReviewState = `${osReview.findings} finding${osReview.findings === 1 ? "" : "s"}${
      osReview.blocking ? `, ${osReview.blocking} blocking` : ""
    }`;
  else if (osReview) osReviewState = "No findings";
  const osScore = osReview?.confidence;
  const osScoreTone: TextTone = osReview?.stale
    ? "faint"
    : osScore && osScore >= 4
      ? "green"
      : osScore === 3
        ? "yellow"
        : osScore
          ? "red"
          : "dim";
  const humanReviewers = reviewers
    .filter((reviewer) => reviewer.human)
    .slice(0, REVIEWERS_SHOWN);
  const otherReviewers = reviewers
    .filter(
      (reviewer) =>
        !reviewer.human &&
        (!showOsReview ||
          !GITHUB_BOT_LOGINS.has(
            (reviewer.login || reviewer.key).toLowerCase(),
          )),
    )
    .slice(0, REVIEWERS_SHOWN);
  // The picker belongs to the request, not to whoever reviewed first. A bot
  // or teammate that merely commented is a status to read; hanging the menu
  // on that row would leave no way to ask someone for a review.
  const pickerIndex = humanReviewers.findIndex(
    (reviewer) => reviewer.requested,
  );
  const pickerReviewer = pickerIndex >= 0 ? humanReviewers[pickerIndex] : null;
  const passiveReviewers = humanReviewers.filter(
    (_, index) => index !== pickerIndex,
  );
  // With no automated review and nobody asked, Review is one add row rather
  // than a heading with nothing under it.
  const reviewEmpty =
    !showOsReview && otherReviewers.length === 0 && humanReviewers.length === 0;

  // A capture is shown, not listed: `contact-dark.png` names a file without
  // saying what is in it. A report or a data file is the other way round, and
  // its name IS the content. Rather than split the band down that line and
  // leave the files stranded under a strip of pictures, the whole folder is
  // drawn one way at a time and the heading's toggle says which. A file with
  // nothing to show gets a glyph in the picture's place; a picture in the list
  // gets a thumbnail in the row's rail.
  const shown = assets.slice(
    0,
    assetView === "preview" ? ASSET_FRAMES_SHOWN : ASSETS_SHOWN,
  );
  const assetsHidden = assets.length - shown.length;

  async function rerunOsReview() {
    if (!pr || !canRerunOsReview || reviewStarting) return;
    setReviewStarting(true);
    setReviewError(null);
    await (async () => {
      const result = await triggerPrActionApi(
        session.id,
        "review",
        getCurrentUser(),
        session.repo || undefined,
      );
      if (!result.ok)
        throw new Error(result.error || result.message || "Couldn't start");
      void prResource.mutate(
        { ...pr, reviewActive: true },
        { revalidate: false },
      );
    })()
      .catch((error) => {
        setReviewError(errorMessage(error, "Couldn't start the re-review"));
      })
      .finally(() => setReviewStarting(false));
  }

  async function cancelOsReview() {
    if (!pr?.reviewActive || reviewCancelling) return;
    setReviewCancelling(true);
    setReviewError(null);
    await (async () => {
      await cancelPrReviewApi(
        session.id,
        getCurrentUser(),
        session.repo || undefined,
      );
      // The stop request is durable before the API answers. Return to the last
      // completed result immediately while the worker unwinds in the background.
      void prResource.mutate(
        { ...pr, reviewActive: false },
        { revalidate: false },
      );
    })()
      .catch((error) => {
        setReviewError(errorMessage(error, "Couldn't cancel the review"));
      })
      .finally(async () => {
        setReviewCancelling(false);
      });
  }

  async function fixOsReview() {
    if (!canFixOsReview || fixBusy) return;
    setFixBusy(true);
    setFixError(null);
    await (async () => {
      const result = await triggerPrActionApi(
        session.id,
        "autofix",
        getCurrentUser(),
        session.repo || undefined,
      );
      if (!result.ok)
        throw new Error(result.error || result.message || "Couldn't start");
      if (result.openSession && result.bksId && onOpenSession) {
        go(() => onOpenSession(result.bksId!, result.session ?? null));
      }
    })()
      .catch((error) => {
        setFixError(errorMessage(error, "Couldn't start Auto-fix"));
      })
      .finally(async () => {
        setFixBusy(false);
      });
  }

  function pickReviewer(name: string | null, recipients?: string[]) {
    if (reviewBusy) return;
    const previous = selectedReview;
    const next = name
      ? recipients
        ? {
            to: name,
            recipients,
            by: getCurrentUser(),
            at: new Date().toISOString(),
          }
        : {
            to: name,
            by: getCurrentUser(),
            at: new Date().toISOString(),
          }
      : null;
    setSelectedReview(next);
    setReviewError(null);
    setReviewBusy(true);
    // A workspace-level request can be stored on a sibling session. Change or
    // clear that owner, while a brand-new request still belongs to this session.
    const owner = (previous && reviewRequestSessionId) || session.id;
    onReviewChange?.(owner, next);
    setSessionReviewerApi(owner, name, getCurrentUser())
      .catch((error) => {
        setSelectedReview(previous);
        onReviewChange?.(owner, previous);
        setReviewError(errorMessage(error, "Failed to set reviewer"));
      })
      .finally(() => setReviewBusy(false));
  }

  function fileChangeRow(file: SummaryChangeFile) {
    const slash = file.path.lastIndexOf("/");
    const directory = slash >= 0 ? file.path.slice(0, slash + 1) : "";
    const filename = slash >= 0 ? file.path.slice(slash + 1) : file.path;
    const path = (
      <span {...stylex.props(styles.filePath)}>
        {directory && (
          <span {...stylex.props(styles.fileDir)}>{directory}</span>
        )}
        <span {...stylex.props(styles.fileName)}>{filename}</span>
      </span>
    );
    const stats = (
      <span {...stylex.props(styles.fileStats)}>
        {file.additions > 0 && (
          <span {...stylex.props(styles.added)}>+{file.additions}</span>
        )}
        {file.deletions > 0 && (
          <span {...stylex.props(styles.removed)}>−{file.deletions}</span>
        )}
      </span>
    );
    const options = {
      diffStyle: "unified" as const,
      disableFileHeader: true,
      overflow: "scroll" as const,
      enableLineSelection: false,
      theme: diffTheme === "light" ? "pierre-light" : "pierre-dark",
      themeType: diffTheme,
    };

    return (
      <Popover.Root key={file.key} exclusive={false}>
        <Popover.Trigger
          openOnHover={Boolean(file.patch)}
          delay={200}
          closeDelay={90}
          onClick={() => go(() => onOpenPanelTab("changes"))}
          aria-label={`${file.path} · open in Changes`}
          // A file under Changes: the card's row, a step shorter, so the
          // list reads as the Changes row's children.
          render={<WorkspaceSummaryRow kind="file" />}
        >
          <span {...stylex.props(wsSummary.rail)} aria-hidden />
          {path}
          {stats}
        </Popover.Trigger>
        {file.patch && (
          <Popover.Popup
            portalContainer={
              typeof document !== "undefined" ? document.body : undefined
            }
            side={embedded ? "top" : "left"}
            align="start"
            sideOffset={10}
            elevation="lg"
            xstyle={[styles.diffPopup, styles.filePopup]}
          >
            {/* The panel fill sits on a box of its own: the popup's surface
                is glass, and this one reads as a page of code. */}
            <div {...stylex.props(styles.filePopupBody)}>
              <div {...stylex.props(styles.fileDiff)}>
                <div {...stylex.props(styles.fileDiffHead)}>
                  {path}
                  {stats}
                </div>
                <div {...stylex.props(styles.fileDiffBody)}>
                  <PatchFileDiff
                    patch={file.patch}
                    path={file.path}
                    options={options}
                  />
                </div>
              </div>
            </div>
          </Popover.Popup>
        )}
      </Popover.Root>
    );
  }

  function setCommitDetailsOpen(open: boolean, sha: string, repo?: string) {
    if (!open) {
      setOpenCommit((current) => (current?.sha === sha ? null : current));
      return;
    }
    setOpenCommit({ sha, status: "loading" });
    fetchCommit(sha, repo, { includeChanges: true })
      .then((details) => {
        setOpenCommit((current) => {
          if (current?.sha !== sha) return current;
          return details
            ? { sha, status: "ready", details }
            : { sha, status: "unavailable" };
        });
      })
      .catch(() => {
        setOpenCommit((current) =>
          current?.sha === sha ? { sha, status: "unavailable" } : current,
        );
      });
  }

  function commitDetailsPopup(target: CommitRowTarget) {
    const sha =
      target.kind === "workspace" ? target.commit.sha : target.commit.oid;
    const details =
      openCommit?.sha === sha && openCommit.status === "ready"
        ? openCommit.details
        : null;
    const title =
      details?.title ||
      (target.kind === "workspace"
        ? target.commit.title
        : target.commit.messageHeadline);
    const body =
      details?.body ||
      (target.kind === "pr" ? target.commit.messageBody : undefined);
    const author =
      details?.author ||
      (target.kind === "pr" ? target.commit.author : undefined);
    const committedAt =
      details?.committedAt ||
      (target.kind === "workspace"
        ? target.commit.committedAt
        : target.commit.authoredDate);
    const repo =
      details?.repo ||
      (target.kind === "workspace" ? target.commit.repo : session.repo);
    const shortSha = details?.shortSha || sha.slice(0, 8);
    const prPatchIsCurrent =
      target.kind === "pr" &&
      prCommits.length === 1 &&
      (!pr?.headRefOid || prDiffResource.data?.headRefOid === pr.headRefOid);
    const rawPatch =
      details?.rawPatch ||
      (prPatchIsCurrent ? prDiffResource.data?.patch : undefined);
    const commitDiffOptions = {
      diffStyle: "unified" as const,
      overflow: "scroll" as const,
      enableLineSelection: false,
      theme: diffTheme === "light" ? "pierre-light" : "pierre-dark",
      themeType: diffTheme,
    };

    return (
      <Popover.Popup
        portalContainer={
          typeof document !== "undefined" ? document.body : undefined
        }
        side={embedded ? "top" : "left"}
        align="start"
        sideOffset={10}
        xstyle={[styles.diffPopup, styles.commitPopup]}
      >
        <div {...stylex.props(styles.commitHead)}>
          <span {...stylex.props(styles.commitKicker)}>Commit</span>
          <code {...stylex.props(styles.commitSha)}>{shortSha}</code>
        </div>
        {openCommit?.sha === sha && openCommit.status === "loading" ? (
          <div {...stylex.props(styles.commitLoading)} role="status">
            Loading commit…
          </div>
        ) : (
          <div {...stylex.props(styles.commitBody)}>
            <div {...stylex.props(styles.commitText)}>
              <div {...stylex.props(styles.commitTitle)}>{title}</div>
              {body && (
                <div {...stylex.props(styles.commitMessage)}>{body}</div>
              )}
              <div {...stylex.props(styles.commitMeta)}>
                {author && <span>{author}</span>}
                {repo && <span>{repo}</span>}
                {committedAt && <span>{fullTime(committedAt)}</span>}
                {details && (
                  <span {...stylex.props(styles.commitStats)}>
                    <span>
                      {details.filesChanged} file
                      {details.filesChanged === 1 ? "" : "s"}
                    </span>
                    <span {...stylex.props(styles.added)}>
                      +{details.additions}
                    </span>
                    <span {...stylex.props(styles.removed)}>
                      −{details.deletions}
                    </span>
                  </span>
                )}
              </div>
            </div>
            {rawPatch?.trim() && (
              <PatchDiffs
                key={diffTheme}
                patch={rawPatch}
                options={commitDiffOptions}
                className={stylex.props(styles.commitPatch).className ?? ""}
                header={
                  <div {...stylex.props(styles.commitPatchHead)}>Changes</div>
                }
              />
            )}
            {details?.patchTruncated && (
              <div {...stylex.props(styles.commitTruncated)}>
                Some large changes aren’t shown.
              </div>
            )}
          </div>
        )}
      </Popover.Popup>
    );
  }

  function committedRow(commit: WorkspaceCommit) {
    const expanded = openCommit?.sha === commit.sha;
    return (
      <Popover.Root
        key={commit.sha}
        open={expanded}
        onOpenChange={(open) =>
          setCommitDetailsOpen(open, commit.sha, commit.repo)
        }
        exclusive={false}
      >
        {/* The card's row, like every other row in it: the trigger renders
            its own button. */}
        <Popover.Trigger
          render={<WorkspaceSummaryRow />}
          title="Show commit details"
        >
          <span {...stylex.props(wsSummary.rail)}>
            <IconGitCommit size={20} {...stylex.props(wsSummary.icon)} />
          </span>
          <span {...stylex.props(wsSummary.label)}>{commit.title}</span>
          <span {...stylex.props(wsSummary.state, styles.commitRowStats)}>
            <span>
              {commit.filesChanged} file
              {commit.filesChanged === 1 ? "" : "s"}
            </span>
            <span {...stylex.props(styles.added)}>+{commit.additions}</span>
            <span {...stylex.props(styles.removed)}>−{commit.deletions}</span>
          </span>
        </Popover.Trigger>
        {commitDetailsPopup({ kind: "workspace", commit })}
      </Popover.Root>
    );
  }

  function prCommittedRow(commit: PrCommit) {
    const expanded = openCommit?.sha === commit.oid;
    return (
      <Popover.Root
        key={commit.oid}
        open={expanded}
        onOpenChange={(open) =>
          setCommitDetailsOpen(open, commit.oid, session.repo)
        }
        exclusive={false}
      >
        {/* The card's row, like every other row in it: the trigger renders
            its own button. */}
        <Popover.Trigger
          render={<WorkspaceSummaryRow />}
          title="Show commit details"
        >
          <span {...stylex.props(wsSummary.rail)}>
            <IconGitCommit size={20} {...stylex.props(wsSummary.icon)} />
          </span>
          <span {...stylex.props(wsSummary.label)}>
            {commit.messageHeadline}
          </span>
          <code {...stylex.props(styles.commitRowSha)}>
            {commit.oid.slice(0, 7)}
          </code>
        </Popover.Trigger>
        {commitDetailsPopup({ kind: "pr", commit })}
      </Popover.Root>
    );
  }

  /** Files edited but not yet committed, with the ask to commit them. It
   *  belongs to Changes, so it sits in that group under the Changes row rather
   *  than under a heading of its own, which only said "uncommitted" twice. */
  function uncommittedRow() {
    if (dirty <= 0) return null;
    return (
      <div {...stylex.props(wsSummary.splitRow)}>
        <WorkspaceSummaryRow
          xstyle={wsSummary.splitMain}
          onClick={openUncommittedChanges}
          title="View uncommitted changes"
        >
          <span {...stylex.props(wsSummary.rail)}>
            <IconClock size={20} {...stylex.props(wsSummary.icon)} />
          </span>
          <span {...stylex.props(wsSummary.label)}>
            {dirty} file{dirty === 1 ? "" : "s"} uncommitted
          </span>
        </WorkspaceSummaryRow>
        {send && (
          <Button
            variant="ghost"
            size="sm"
            onClick={askCommit}
            disabled={prompted}
            title={`Ask ${AGENT_NAME} to commit the uncommitted changes and push`}
          >
            {prompted ? "Asked" : "Commit"}
          </Button>
        )}
      </div>
    );
  }

  /** Everything this work changed, in one row: "Changes" and the line totals.
   *  Open, it lists the files, or the commits when there is no file diff. */
  function workRow() {
    if (!hasCommitDetails && !showDiffChanges) return null;
    const commitStats = commits.reduce(
      (sum, commit) => ({
        files: sum.files + commit.filesChanged,
        additions: sum.additions + commit.additions,
        deletions: sum.deletions + commit.deletions,
      }),
      { files: 0, additions: 0, deletions: 0 },
    );
    const added = showDiffChanges ? additions : commitStats.additions;
    const removed = showDiffChanges ? deletions : commitStats.deletions;
    return (
      <div {...stylex.props(group)}>
        <WorkspaceSummaryRow
          onClick={() => setWorkOpen((open) => !open)}
          aria-expanded={workOpen}
        >
          <span {...stylex.props(wsSummary.rail)}>
            <IconFile size={20} {...stylex.props(wsSummary.icon)} />
          </span>
          <span {...stylex.props(wsSummary.label)}>Changes</span>
          {(added > 0 || removed > 0) && (
            <span {...stylex.props(wsSummary.count)}>
              <span {...stylex.props(styles.added)}>+{added}</span>{" "}
              <span {...stylex.props(styles.removed)}>−{removed}</span>
            </span>
          )}
          <IconChevronRight
            size={20}
            {...stylex.props(styles.chevron, workOpen && styles.chevronOpen)}
          />
        </WorkspaceSummaryRow>
        {uncommittedRow()}
        {workOpen &&
          (showDiffChanges ? (
            <div {...stylex.props(styles.fileList)}>
              {changeFiles.map(fileChangeRow)}
            </div>
          ) : prCommits.length > 0 ? (
            prCommits.map(prCommittedRow)
          ) : (
            commits.map(committedRow)
          ))}
      </div>
    );
  }

  function reviewerMenuItems() {
    return (
      <>
        {people.map((person) => (
          <Menu.Item
            key={person.name}
            onClick={() => pickReviewer(person.name)}
          >
            <UserAvatar name={person.name} size={22} />
            <span {...stylex.props(styles.menuLabel)}>{person.name}</span>
            <Menu.Check
              on={selectedReview?.to === person.name}
              size={20}
              xstyle={styles.dimCheck}
            />
          </Menu.Item>
        ))}
        {reviewTeams.length > 0 && <Menu.Separator />}
        {reviewTeams.map((team) => (
          <Menu.Item
            key={team.github}
            onClick={() => pickReviewer(team.github, team.members)}
          >
            <span {...stylex.props(styles.menuTeamGlyph)}>
              <IconStack size={20} />
            </span>
            <span {...stylex.props(styles.menuLabel)}>{team.name}</span>
            <Menu.Check
              on={selectedReview?.to === team.github}
              size={20}
              xstyle={styles.dimCheck}
            />
          </Menu.Item>
        ))}
      </>
    );
  }

  // On a phone every group under the PR band shares one card. A card per
  // section stacked grey plates down the page and outweighed their rows.
  //
  // On desktop the groups have no box (`display: contents`): they stay
  // siblings of the PR band, and carry `wsGroupMarker` so a section right
  // under the band can keep a section's gap (`styles.addAfterBand`).
  const group = embedded
    ? styles.groupEmbedded
    : [styles.groupContents, wsGroupMarker];
  const prGroup = embedded
    ? styles.prGroupEmbedded
    : prGroupRef
      ? styles.prGroupSticky
      : [styles.groupContents, wsGroupMarker];

  return (
    // `data-embedded` is what the phone card's rows and PR band read
    // (`wsCardMarker`): the touch height, and a band that fills the card's
    // first plate.
    <div
      ref={contentRef}
      data-embedded={embedded || undefined}
      {...stylex.props(
        embedded ? styles.contentEmbedded : styles.groupContents,
        wsCardMarker,
      )}
    >
      {/* These two group names are selector hooks: their DOM boxes disappear via
			    `display: contents`, but they are the actual siblings around the PR band.
			    The band flags the PR group with `data-band` and `data-band-alone`
			    (PrStatusBar), so the groups after it never need a `:has()`. */}
      <div
        ref={embedded ? undefined : prGroupRef}
        data-flush={(!embedded && !prGroupRef) || undefined}
        {...sx(prGroup, "ws-summary-pr-group")}
      >
        {/* Which PR, where it stands, and the one thing to do about it. The
				    strip owns all three; this card only says where they go. */}
        {!workspaceIsPreparing && (
          <PrStatusBar
            variant="summary"
            sessionId={session.id}
            repo={session.repo || undefined}
            archived={session.archived}
            prs={session.prs}
            send={send}
            running={running}
            refreshTick={refreshTick}
            onOpenPrTab={() => go(onOpenPr)}
            onOpenStackPr={
              onOpenStackPr
                ? (repo, branch) => go(() => onOpenStackPr(repo, branch))
                : undefined
            }
            onOpenChecksTab={() => go(onOpenChecks)}
            onArchive={onArchive ? () => go(onArchive) : undefined}
          >
            {/* The PR's preview deploy, inside the band with the rest of that
				      PR's state rather than as a loose row under it. It is the globe
				      the header carries while this card is shut: the header stands
				      down when the card is up, the same way it does for the workspace
				      panel, so the deploy is in exactly one place at a time. Renders
				      nothing when the PR has no preview. */}
            <StagingLink
              session={session}
              variant="summary"
              refreshTick={refreshTick}
            />
          </PrStatusBar>
        )}
      </div>

      <SummaryRest embedded={embedded}>
        <div
          {...sx(
            [group, !hasConnectedPr && styles.hidden],
            // Selector hook: a hidden Review leaves the next group right
            // under the band.
            hasConnectedPr
              ? "ws-summary-review-group"
              : "ws-summary-review-group ws-summary-review-off",
          )}
        >
          {/* One review section for both the automated reading and the people asked
				    to review. Its action opens the complete workspace review; the final row
				    owns the picker, so neither action requires the workspace panel. */}
          {reviewEmpty && (
            <WorkspaceSummaryAddRow
              label="Reviewers"
              action="Ask for review"
              disabled={reviewBusy}
            >
              {reviewerMenuItems()}
            </WorkspaceSummaryAddRow>
          )}
          <div
            {...sx(
              [
                wsSummary.section,
                styles.reviewHeading,
                embedded
                  ? styles.reviewHeadingEmbedded
                  : styles.reviewHeadingCard,
                reviewEmpty && styles.hidden,
              ],
              "ws-summary-review-heading",
            )}
          >
            {reviewMode ? (
              <span>Review</span>
            ) : (
              // The section's name is its link: a plain ghost Button, pulled
              // back by its own padding so the word stays on the label column.
              <Button
                variant="ghost"
                size="sm"
                xstyle={styles.reviewLink}
                trailing={<IconChevronRight size={20} />}
                onClick={() => go(onOpenPr)}
                aria-label="Open review"
              >
                Review
              </Button>
            )}
            {!pickerReviewer && (
              <WorkspaceSummaryAdd label="Ask for review" disabled={reviewBusy}>
                {reviewerMenuItems()}
              </WorkspaceSummaryAdd>
            )}
          </div>
          {showOsReview && (
            <>
              {canRerunOsReview && !osReviewActive ? (
                <div {...stylex.props(wsSummary.splitRow)}>
                  <WorkspaceSummaryRow
                    xstyle={wsSummary.splitMain}
                    onClick={() => go(() => onOpenPanelTab("info"))}
                    title={`${AGENT_NAME}${osScore ? ` · ${osScore}/5` : ""} · ${osReviewState}`}
                  >
                    <span {...stylex.props(wsSummary.rail)}>
                      <IconRobot size={20} {...stylex.props(wsSummary.icon)} />
                    </span>
                    <span {...stylex.props(wsSummary.label)}>
                      {AGENT_NAME}
                      {osScore ? (
                        <>
                          <span {...stylex.props(styles.separator)}> · </span>
                          <span
                            {...stylex.props(
                              styles.score,
                              toneText[osScoreTone],
                            )}
                          >
                            {osScore}/5
                          </span>
                        </>
                      ) : null}
                    </span>
                    <span {...stylex.props(wsSummary.state, styles.separator)}>
                      New commits
                    </span>
                  </WorkspaceSummaryRow>
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => void rerunOsReview()}
                    disabled={reviewStarting}
                  >
                    Re-review
                  </Button>
                </div>
              ) : (
                <WorkspaceSummaryRow
                  xstyle={styles.osReviewRow}
                  onClick={
                    osReviewActive
                      ? () => void cancelOsReview()
                      : canFixOsReview
                        ? () => void fixOsReview()
                        : () => go(() => onOpenPanelTab("info"))
                  }
                  disabled={reviewStarting || reviewCancelling || fixBusy}
                  aria-label={
                    osReviewActive
                      ? `Cancel ${AGENT_NAME} review`
                      : canFixOsReview
                        ? `Fix ${AGENT_NAME} review findings`
                        : undefined
                  }
                  title={`${AGENT_NAME}${osScore ? ` · ${osScore}/5` : ""} · ${
                    reviewCancelling ? "Cancelling…" : osReviewState
                  }`}
                >
                  <span {...stylex.props(wsSummary.rail)}>
                    <IconRobot
                      size={20}
                      {...stylex.props(
                        wsSummary.icon,
                        osReviewActive && styles.reviewing,
                      )}
                    />
                  </span>
                  <span {...stylex.props(wsSummary.label)}>
                    {AGENT_NAME}
                    {osReviewActive ? (
                      <>
                        <span {...stylex.props(styles.separator)}> · </span>
                        <span {...stylex.props(styles.reviewingLabel)}>
                          {reviewCancelling ? "Cancelling…" : "Reviewing…"}
                        </span>
                      </>
                    ) : osScore ? (
                      <>
                        <span {...stylex.props(styles.separator)}> · </span>
                        <span
                          {...stylex.props(styles.score, toneText[osScoreTone])}
                        >
                          {osScore}/5
                        </span>
                      </>
                    ) : null}
                  </span>
                  {osReviewActive ? (
                    <span {...stylex.props(wsSummary.action)}>
                      {reviewCancelling ? "Stopping" : "Cancel"}
                    </span>
                  ) : canFixOsReview ? (
                    <span {...stylex.props(wsSummary.action, styles.fixAction)}>
                      {fixBusy ? "Starting…" : "Fix"}
                    </span>
                  ) : (
                    <span
                      {...stylex.props(
                        wsSummary.state,
                        osReview?.blocking
                          ? styles.fixAction
                          : styles.osStateQuiet,
                      )}
                    >
                      {osReviewState}
                    </span>
                  )}
                </WorkspaceSummaryRow>
              )}
              {fixError && (
                <InlineAlert appearance="plain" xstyle={styles.alert}>
                  {fixError}
                </InlineAlert>
              )}
            </>
          )}
          {otherReviewers.map((reviewer) => (
            <WorkspaceSummaryRow
              key={reviewer.key}
              onClick={() => go(onOpenPr)}
              title={`${reviewer.name} · ${reviewer.state}`}
            >
              <span {...stylex.props(wsSummary.rail)}>
                <ReviewerAvatar reviewer={reviewer} />
              </span>
              <span {...stylex.props(wsSummary.label)}>{reviewer.name}</span>
              <span {...stylex.props(wsSummary.state, reviewTone(reviewer))}>
                {reviewer.state}
              </span>
            </WorkspaceSummaryRow>
          ))}

          {pickerReviewer && (
            <Menu.Root>
              <Menu.Trigger
                render={<WorkspaceSummaryRow />}
                disabled={reviewBusy}
              >
                <span {...stylex.props(wsSummary.rail)}>
                  <ReviewerAvatar reviewer={pickerReviewer} />
                </span>
                <span {...stylex.props(wsSummary.label)}>
                  {pickerReviewer.name}
                </span>
                <span
                  {...stylex.props(wsSummary.state, reviewTone(pickerReviewer))}
                >
                  {pickerReviewer.state}
                </span>
                <IconChevronDown
                  size={20}
                  {...stylex.props(styles.pickerChevron)}
                />
              </Menu.Trigger>
              <Menu.Popup align="end" sideOffset={6}>
                {reviewerMenuItems()}
                <Menu.Separator />
                <Menu.Item onClick={() => pickReviewer(null)}>
                  <span {...stylex.props(styles.clearRequest)}>
                    Clear review request
                  </span>
                </Menu.Item>
              </Menu.Popup>
            </Menu.Root>
          )}
          {passiveReviewers.map((reviewer) => (
            <WorkspaceSummaryRow
              key={reviewer.key}
              onClick={() => go(() => onOpenPanelTab("info"))}
              title={`${reviewer.name} · ${reviewer.state}`}
            >
              <span {...stylex.props(wsSummary.rail)}>
                <ReviewerAvatar reviewer={reviewer} />
              </span>
              <span {...stylex.props(wsSummary.label)}>{reviewer.name}</span>
              <span {...stylex.props(wsSummary.state, reviewTone(reviewer))}>
                {reviewer.state}
              </span>
            </WorkspaceSummaryRow>
          ))}
          {reviewError && (
            <InlineAlert appearance="plain" xstyle={styles.alert}>
              {reviewError}
            </InlineAlert>
          )}
        </div>

        {collaboratorState && !hideCollaborators && (
          <WorkspaceSummaryCollaborators
            state={collaboratorState}
            group={group}
          />
        )}

        {workRow() ??
          (dirty > 0 && <div {...stylex.props(group)}>{uncommittedRow()}</div>)}

        {/* The live page, right under the work it shows and above the
				    screenshots and assets: those strips can run to a hundred frames,
				    and the page last in the card ended up below the fold. Not on a
				    phone, which has no side panel to keep the page in. */}
        {browser && !embedded && (
          <div {...stylex.props(group)}>
            <WorkspaceSummaryBrowser
              frame={browser.frame}
              onOpen={() => go(browser.onOpen)}
            />
          </div>
        )}

        {media.length > 0 && (
          <div {...stylex.props(group)}>
            {/* The strip carries recordings too, but screenshots are what
					    people call the set, so that is the word to head it with. What
					    separates this band from the assets under it is still the
					    source: one is what appeared in the conversation, the other is
					    what the session wrote. Same word the Workspace panel uses. */}
            <div
              {...stylex.props(wsSummary.section, styles.screenshotsHeading)}
            >
              <span>Screenshots</span>
              {/* Every frame is available in the strip. Keep the count beside
						    the label so the heading reads as one fact rather than two
						    ends of a row. */}
              <span {...stylex.props(wsSummary.count, styles.headingCount)}>
                {media.length}
              </span>
            </div>
            {/* No view toggle on this band, unlike Assets: a picture someone
					    pasted into the conversation has no filename, so a row of one
					    would be a timestamp and nothing you could act on. */}
            <div {...stylex.props(wsSummary.strip)}>
              {media.map((item, index) => (
                <MediaButton
                  key={`${item.sessionId}:${item.at}:${index}`}
                  // One width for every frame, a lone one included. A single
                  // picture taken up to the card's width reads as a hero in a
                  // list of quiet rows, and pushes everything under it a
                  // screenshot's height down for no more information.
                  {...stylex.props(
                    wsSummary.frame,
                    wsSummary.framePair,
                    wsFrameMarker,
                  )}
                  // Open the same complete set shown in the strip. The card stays
                  // up behind it while the lightbox pages between frames.
                  onClick={(event) =>
                    openLightbox(media, index, event.currentTarget)
                  }
                  title={[item.sessionTitle, fullTime(item.at)]
                    .filter(Boolean)
                    .join(" · ")}
                >
                  <span {...stylex.props(wsSummary.frameBody)}>
                    <span {...stylex.props(wsSummary.frameMedia)}>
                      {item.kind === "video" ? (
                        <>
                          <video
                            src={`${item.src}#t=0.1`}
                            muted
                            playsInline
                            preload="metadata"
                            {...stylex.props(styles.framePicture)}
                          />
                          <span {...stylex.props(styles.playOverlay)}>
                            <span {...stylex.props(styles.playDisc)}>
                              <IconPlay size={20} />
                            </span>
                          </span>
                        </>
                      ) : (
                        <img
                          src={item.src}
                          alt=""
                          loading="lazy"
                          {...stylex.props(styles.framePicture)}
                        />
                      )}
                    </span>
                  </span>
                </MediaButton>
              ))}
            </div>
          </div>
        )}

        {assets.length > 0 && (
          <div {...stylex.props(group)}>
            <div {...stylex.props(wsSummary.section, styles.assetsHeading)}>
              <span {...stylex.props(styles.assetsLabel)}>
                <span>Assets</span>
                <span {...stylex.props(wsSummary.count, styles.headingCount)}>
                  {assets.length}
                </span>
              </span>
              <AssetViewToggle mode={assetView} onChange={setAssetView} />
            </div>
            {assetView === "preview" ? (
              <div {...stylex.props(wsSummary.strip)}>
                {shown.map((file) => (
                  <MediaButton
                    key={file.path}
                    // One width, however many there are: two frames plus a
                    // sliver of the next is what says the strip scrolls, and a
                    // lone picture blown up to the card reads as a hero in a
                    // list of quiet rows. It also keeps the two strips the same
                    // size when a card shows both.
                    {...stylex.props(
                      wsSummary.frame,
                      wsSummary.framePair,
                      wsFrameMarker,
                    )}
                    onClick={() => openAsset(file.path)}
                    title={file.path}
                  >
                    <span {...stylex.props(wsSummary.frameBody)}>
                      <span {...stylex.props(wsSummary.frameMedia)}>
                        {assetPreviewKind(file.path) === "video" ? (
                          <>
                            <video
                              // #t=0.1 seeks to the first frame and paints it as
                              // a poster; without it the tile stays blank.
                              src={`${sessionAssetPreviewUrl(session.id, file)}#t=0.1`}
                              muted
                              playsInline
                              preload="metadata"
                              {...stylex.props(styles.framePicture)}
                            />
                            <span {...stylex.props(styles.playOverlay)}>
                              <span {...stylex.props(styles.playDisc)}>
                                <IconPlay size={20} />
                              </span>
                            </span>
                          </>
                        ) : isVisualAsset(file.path) ? (
                          <img
                            src={sessionAssetPreviewUrl(session.id, file)}
                            alt=""
                            loading="lazy"
                            {...stylex.props(styles.framePicture)}
                          />
                        ) : (
                          // A report or a data file has no picture to show, so it
                          // holds the same tile with a glyph in it rather than
                          // dropping out of the set and stranding itself below.
                          <span {...stylex.props(styles.fileTile)}>
                            <IconFile size={22} />
                          </span>
                        )}
                      </span>
                      <span {...stylex.props(wsSummary.frameCaption)}>
                        {/* The folder is usually shared across a set of
										    variants; the filename is what tells them apart. */}
                        {file.path.split("/").pop() || file.path}
                      </span>
                    </span>
                  </MediaButton>
                ))}
              </div>
            ) : (
              shown.map((file) => (
                <WorkspaceSummaryRow
                  key={file.path}
                  onClick={() => openAsset(file.path)}
                  title={file.path}
                >
                  <span {...stylex.props(wsSummary.rail)}>
                    {assetPreviewKind(file.path) === "image" ? (
                      <img
                        src={sessionAssetPreviewUrl(session.id, file)}
                        alt=""
                        loading="lazy"
                        {...stylex.props(wsSummary.thumb)}
                      />
                    ) : assetPreviewKind(file.path) === "video" ? (
                      // A poster frame at 16px is a smudge, so a recording
                      // says what it is instead.
                      <IconPlayRectangle
                        size={20}
                        {...stylex.props(wsSummary.icon)}
                      />
                    ) : (
                      <IconFile size={20} {...stylex.props(wsSummary.icon)} />
                    )}
                  </span>
                  <span {...stylex.props(wsSummary.label)}>{file.path}</span>
                </WorkspaceSummaryRow>
              ))
            )}
            {/* Only under the list, where the last row is the only thing that
					    says the folder ends here. The strip answers it three times over:
					    the heading carries the count, the sliver of the next frame says
					    it scrolls, and each tile previews its file on top. */}
            {assetView === "list" && assetsHidden > 0 && (
              <WorkspaceSummaryRow onClick={() => go(onOpenAssets)}>
                <span {...stylex.props(wsSummary.rail)} />
                <span {...stylex.props(wsSummary.label, styles.viewAll)}>
                  View all {assets.length}
                </span>
              </WorkspaceSummaryRow>
            )}
          </div>
        )}
      </SummaryRest>
    </div>
  );
}

/** On a phone, one card under the PR band for every other group. On desktop
 *  no element at all, so the groups stay siblings of the PR band. */
function SummaryRest({
  embedded,
  children,
}: {
  embedded: boolean;
  children: React.ReactNode;
}) {
  if (!embedded) return <>{children}</>;
  return <div {...stylex.props(styles.rest)}>{children}</div>;
}

const styles = stylex.create({
  /** The reviewer picker's tick, in a quiet ink rather than the accent. */
  dimCheck: { color: color.dim },
  // The summary stays above sticky workspace chrome, but reserves the final
  // z-index step for hover previews opened from inside the card.
  positioner: { zIndex: layer.frameHole },
  /** The card's corner, a step rounder than a menu's. */
  cardCorner: { borderRadius: radius.xl },
  invisible: { visibility: "hidden" },
  hidden: { display: "none" },
  // A file's diff, or a commit's, beside the card.
  diffPopup: {
    display: "flex",
    flexDirection: "column",
    maxHeight: summaryCard.diffMaxHeight,
    overflow: "hidden",
  },
  filePopup: { width: summaryCard.fileDiffWidth },
  filePopupBody: {
    display: "flex",
    flex: "1",
    minHeight: 0,
    flexDirection: "column",
    backgroundColor: color.panel,
    paddingInline: space.s12,
    paddingBlock: space.s10,
  },
  commitPopup: { width: summaryCard.commitDiffWidth, padding: space.s0 },
  commitPatch: {
    borderTopStyle: "solid",
    borderTopWidth: stroke.hairline,
    borderColor: color.divider,
    backgroundColor: workspaceColor.codeWell,
    fontSize: text.label,
  },
  clearRequest: { color: color.dim },
  // On a phone every group under the PR band shares one card.
  groupEmbedded: {
    display: { default: "flex", ":empty": "none" },
    flexDirection: "column",
  },
  groupContents: { display: "contents" },
  prGroupEmbedded: {
    display: "flex",
    flexDirection: "column",
    overflow: "hidden",
    borderRadius: radius.xxl,
    ["cornerShape"]: corner.squircle,
    backgroundColor: color.raised,
    paddingBlock: space.s0,
  },
  prGroupSticky: {
    position: "sticky",
    top: space.s0,
    zIndex: layer.sticky,
    display: "flex",
    flexDirection: "column",
    backgroundColor: color.panelSurface,
    paddingTop: space.s8,
  },
  contentEmbedded: {
    display: "flex",
    flexDirection: "column",
    gap: space.s10,
  },
  reviewHeading: { gap: space.s8 },
  reviewHeadingEmbedded: { height: controlHeight.touch },
  // Match the sibling group wrappers, then reach into Review. Keep a small
  // breath after the PR without splitting the two groups apart.
  reviewHeadingCard: {
    height: summaryCard.fileRowHeight,
    marginTop: {
      default: space.s12,
      ":first-child": space.s4,
      [stylex.when.ancestor(
        ":is(.ws-summary-pr-group[data-band-alone] + .ws-summary-review-group)",
        wsGroupMarker,
      )]: space.s4,
    },
  },
  // The section's name is its link, pulled back by its own padding so the
  // word stays on the label column.
  reviewLink: { marginInlineStart: `-${space.s12}` },
  osReviewRow: {
    cursor: { default: null, ":disabled": "default" },
    opacity: { default: null, ":disabled": opacity.quiet },
  },
  score: { fontVariantNumeric: "tabular-nums" },
  alert: { paddingInline: space.s16, paddingBlock: space.s4 },
  teamGlyph: {
    flexShrink: 0,
    color: color.dim,
  },
  filePath: {
    display: "flex",
    minWidth: 0,
    flex: 1,
    alignItems: "baseline",
    textAlign: "left",
    fontSize: text.label,
  },
  fileDir: {
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
    color: color.dim,
  },
  fileName: {
    maxWidth: "100%",
    flexShrink: 0,
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
    color: color.fg,
  },
  fileStats: {
    display: "inline-flex",
    flexShrink: 0,
    alignItems: "center",
    gap: space.s4,
    fontSize: text.meta,
    fontWeight: weight.strong,
    fontVariantNumeric: "tabular-nums",
  },
  added: {
    color: color.green,
  },
  removed: {
    color: color.red,
  },
  fileDiff: {
    display: "flex",
    minHeight: 0,
    flex: 1,
    flexDirection: "column",
    overflow: "hidden",
  },
  fileDiffHead: {
    marginBottom: space.s8,
    display: "flex",
    minWidth: 0,
    alignItems: "baseline",
    justifyContent: "space-between",
    gap: space.s8,
  },
  fileDiffBody: {
    minHeight: 0,
    flex: 1,
    overflow: "auto",
    fontSize: text.label,
  },
  commitHead: {
    display: "flex",
    alignItems: "baseline",
    justifyContent: "space-between",
    gap: space.s10,
    borderBottomStyle: "solid",
    borderBottomWidth: stroke.hairline,
    borderColor: color.divider,
    backgroundColor: color.page,
    paddingInline: space.s12,
    paddingBlock: space.s10,
  },
  commitKicker: {
    fontSize: text.label,
    fontWeight: weight.strong,
    color: color.fg,
  },
  commitSha: {
    fontSize: text.meta,
    fontWeight: weight.regular,
    color: color.faint,
  },
  commitLoading: {
    padding: space.s12,
    fontSize: text.meta,
    fontWeight: weight.regular,
    color: color.faint,
  },
  commitBody: {
    overflowY: "auto",
  },
  commitText: {
    padding: space.s12,
    fontSize: text.meta,
    fontWeight: weight.regular,
    color: color.dim,
  },
  commitTitle: {
    fontSize: text.label,
    lineHeight: leading.relaxed,
    fontWeight: weight.strong,
    color: color.fg,
  },
  commitMessage: {
    marginTop: space.s8,
    lineHeight: leading.relaxed,
    whiteSpace: "pre-wrap",
  },
  commitMeta: {
    marginTop: space.s12,
    display: "flex",
    flexWrap: "wrap",
    alignItems: "baseline",
    columnGap: space.s8,
    rowGap: space.s4,
  },
  commitStats: {
    display: "inline-flex",
    gap: space.s6,
    fontVariantNumeric: "tabular-nums",
  },
  commitPatchHead: {
    paddingInline: space.s12,
    paddingBlock: space.s8,
    fontSize: text.meta,
    fontWeight: weight.strong,
    color: color.dim,
  },
  commitTruncated: {
    borderTopStyle: "solid",
    borderTopWidth: stroke.hairline,
    borderColor: color.divider,
    backgroundColor: color.page,
    padding: space.s12,
    fontSize: text.meta,
    fontWeight: weight.regular,
    color: color.faint,
  },
  commitRowStats: {
    display: "flex",
    alignItems: "baseline",
    gap: space.s8,
    color: color.dim,
    fontVariantNumeric: "tabular-nums",
  },
  commitRowSha: {
    flexShrink: 0,
    fontSize: text.meta,
    fontWeight: weight.regular,
    color: color.faint,
  },
  chevron: {
    flexShrink: 0,
    color: color.faint,
    transitionProperty: {
      default: "transform, translate, scale, rotate",
      [media.reducedMotion]: "none",
    },
    transitionTimingFunction: motion.ease,
    transitionDuration: motion.micro,
  },
  fileList: {
    paddingBottom: space.s4,
  },
  menuLabel: {
    minWidth: 0,
    flex: 1,
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
  },
  menuTeamGlyph: {
    display: "grid",
    width: summaryCard.teamGlyph,
    height: summaryCard.teamGlyph,
    placeItems: "center",
    color: color.dim,
  },
  separator: {
    color: color.faint,
  },
  reviewing: {
    animationName: pulse,
    animationDuration: summaryCard.pulseDuration,
    animationTimingFunction: "cubic-bezier(0.4, 0, 0.6, 1)",
    animationIterationCount: "infinite",
  },
  reviewingLabel: {
    color: color.dim,
  },
  fixAction: {
    color: color.red,
  },
  pickerChevron: {
    flexShrink: 0,
    color: color.faint,
  },
  screenshotsHeading: {
    gap: space.s6,
  },
  headingCount: {
    color: color.faint,
  },
  framePicture: {
    height: "100%",
    width: "100%",
    objectFit: "contain",
  },
  playOverlay: {
    pointerEvents: "none",
    position: "absolute",
    inset: 0,
    display: "grid",
    placeItems: "center",
  },
  playDisc: {
    display: "grid",
    width: summaryCard.playDisc,
    height: summaryCard.playDisc,
    placeItems: "center",
    borderRadius: radius.pill,
    ["cornerShape"]: "round",
    backgroundColor: tint.black45,
    color: color.onScrim,
    WebkitBackdropFilter: blur.dropWash,
    backdropFilter: blur.dropWash,
  },
  assetsHeading: {
    justifyContent: "space-between",
    gap: space.s8,
    height: {
      default: null,
      [media.phone]: controlHeight.touch,
    },
  },
  assetsLabel: {
    display: "flex",
    alignItems: "center",
    gap: space.s6,
  },
  fileTile: {
    display: "grid",
    height: "100%",
    width: "100%",
    placeItems: "center",
    color: color.faint,
  },
  viewAll: {
    color: color.dim,
  },
  rest: {
    display: {
      default: "flex",
      ":empty": "none",
    },
    flexDirection: "column",
    gap: space.s8,
    overflow: "hidden",
    borderRadius: radius.xxl,
    backgroundColor: color.raised,
    paddingBlock: space.s8,
    ["cornerShape"]: corner.squircle,
  },
  osStateQuiet: {
    color: color.dim,
  },
  chevronOpen: {
    rotate: "90deg",
  },
});
