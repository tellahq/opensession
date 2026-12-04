import { repoLabel } from "../lib/repo-label";
import { AGENT_NAME } from "../lib/brand";
import { randomUUID } from "../lib/random-uuid";
import { preloadDiffHighlighter } from "../lib/diff-highlighter";
import React, {
  useEffect,
  useEffectEvent,
  useLayoutEffect,
  useState,
  useRef,
} from "react";
import { createPortal } from "react-dom";
import type {
  PrCheck,
  PrDetails,
  SessionPrRef,
  SessionWalkthrough,
  UnifiedSession,
  WSClientMessage,
  WSServerMessage,
} from "../lib/types";
import { WalkthroughCard } from "./WalkthroughCard";
import { PrOverviewPage } from "./pr/PrOverviewPage";
import { PhoneReviewHeader } from "./pr/PhoneReviewHeader";
import { DiffStat } from "./DiffStat";
import { PrFilesPage } from "./pr/PrFilesPage";
import { PrCommitsPage } from "./pr/PrCommitsPage";
import { PrChecksPage } from "./pr/PrChecksPage";
import { PrIdentityLine } from "./pr/PrIdentityLine";
import { FinishReviewDialog } from "./pr/FinishReviewDialog";
import {
  allowedReviewEvent,
  canGiveReviewVerdict,
  type ReviewEvent,
} from "../lib/review-verdicts";
import { usePeople } from "../lib/people";
import { useConfirm } from "../ui/confirm";
import { useSessionShipResource } from "../hooks/useApiResources";
import { DiffPanel } from "./DiffPanel";
import { ShipActions } from "./ShipActions";
import {
  API_BASE,
  fetchPrViewedFiles,
  fetchPrFile,
  setPrFilesViewed,
  fetchGitStatus,
  fetchWorktreeFile,
  saveWorktreeFile,
  submitPrReviewApi,
  mergePrApi,
  closePrApi,
  markPrReadyApi,
  unlinkPrApi,
} from "../lib/api";
import {
  submitPrPreviewReviewApi,
  mergePrPreviewApi,
  closePrPreviewApi,
  markPrPreviewReadyApi,
} from "../lib/api";
import type { MergeOptions } from "../lib/api/prs";
import {
  MERGE_CHOICE_LABEL,
  MERGE_CHOICE_SHORT,
  MERGE_CHOICE_TITLE,
  mergeChoices,
  type MergeChoice,
} from "../lib/merge-choices";
import * as stylex from "@stylexjs/stylex";
import { Button, type ButtonLayoutStyles } from "../ui/button";
import { ListRow } from "../ui/list-row";
import {
  color,
  controlHeight,
  corner,
  geometry,
  leading,
  media,
  motion,
  radius,
  space,
  stroke,
  text,
  weight,
} from "../ui/tokens.stylex";
import { toast } from "../ui/toast";
import type { FileDiffMetadata } from "@pierre/diffs";
import type { CommentTarget, PendingComment } from "../lib/commentable-diff";
import { getCurrentUser, useAuthStatus, useCurrentUser } from "./UserPicker";
import { renderPrCommentMarkdown } from "../lib/markdown";
import { useMarkdownRepo } from "./MarkdownBody";
import { isOutdatedReviewComment } from "../lib/pr-comments";
import {
  dedupeTargets,
  matchFocusTarget,
  targetPrRef,
  type PrFocus,
  type PrTarget,
} from "../lib/pr-focus";
import { providerFromUrl, prCapabilities } from "../lib/provider";
import { errorMessage } from "../lib/error-message";
import {
  IconBranches,
  IconCheck,
  IconChecklist,
  IconCheckCircle,
  IconFile,
  IconGitCommit,
  IconChevronLeft,
  IconCopy,
  IconDotsHorizontal,
  IconGitMerge,
  IconGlobe,
  IconPlus,
  IconSliders,
  IconUndo,
  IconX,
  IconClock,
  IconWarningTriangle,
} from "./icons";
import { Menu, MENU_ICON, MenuLabel } from "../ui/menu";
import { Tooltip } from "../ui/tooltip";
import { UnderlineTabs } from "../ui/tabs";
import { PhoneTopBarAction } from "../ui/top-bar";
import { Popover } from "../ui/popover";
import { Segmented, SegmentedOption } from "../ui/segmented";
import { SettingRow } from "../ui/setting-row";
import {
  CodeDisplaySettings,
  CodeOrganizationSettings,
  DiffSourceSetting,
} from "./CodeDisplaySettings";
import {
  useCodeDisplaySettings,
  useCodeOrganizationSettings,
} from "../hooks/useCodeDisplaySettings";

import { checkClass, isDeployment, summarize } from "../lib/pr-status-derive";
import { prStatusDisplay, prStatusMark } from "../lib/pr-status";
import { prStateText } from "../lib/workspace-summary-classes";
import { PrStateIcon } from "./pr/PrStateIcon";
import { prSeriesStyles } from "../lib/pr-tone-classes";
import { prScale } from "../lib/prs.stylex";
import { SELECTABLE } from "../ui/dialog-styles";
import { focusStyles } from "../ui/focus-styles";
import { classString, sx } from "../ui/sx";
import { stripHtmlComments } from "../lib/pr-prompts";
import { LinkPrControl } from "./pr/LinkPrControl";
import { PrCard } from "./pr/PrCard";
import { StackLinkSection } from "./pr/Stack";
import { PrStackChip } from "./pr/StackPopover";
import { ReviewRail } from "./pr/ReviewRail";
import { MergeBox, MergeStatusIcon } from "./pr/MergeBox";
import { PR_COMMENTS_HEADING_ID } from "./pr/PrViews";
import { GitStatusRows } from "./pr/GitStatus";
import { ReviewToolbar } from "./pr/ReviewToolbar";
import { EmptyState, LoadingState } from "../ui/state";
import { revealDiffFile } from "../lib/diff-navigation";
import { canCommentOnReview } from "../lib/review-navigation";
import { useIsPhone } from "../hooks/useIsPhone";
import { BrandMark } from "./BrandTile";
import { useCopy } from "../ui/copy";
import { useDeferredMergePhase } from "../hooks/useDeferredMerge";
import { useOptionalSessionSocket } from "../hooks/useSessionSocket";
import { usePrData } from "../hooks/usePrData";
import { sectionsForFiles, splitPatchByFile } from "../lib/pr-review-guide";
import { ruleGroups } from "../lib/review-groups";
import { useLocalReviewedFiles } from "../hooks/useLocalReviewedFiles";
import {
  cancelDeferredMergeByKey,
  deferredMergeKey,
  mergeFailedMessage,
  scheduleDeferredMerge,
} from "../lib/deferred-merge";

type CodeView = "all" | "guide" | "flow";
type DiffSource = "pull-request" | "worktree";
export type PrReviewPage = "overview" | "commits" | "checks" | "files";

const NO_PR_FILES: NonNullable<PrDetails["files"]> = [];
const NOOP_SEND = () => {};

interface Props {
  sessionId: string;
  phoneNavigation?: React.ReactNode;
  /** When provided, the review action bar offers "Open workspace" (Reviews view). */
  onOpenSession?: () => void;
  /** Menu label for `onOpenSession` where it returns rather than opens. */
  openSessionLabel?: string;
  /** Append PR/check/comment context to this session's composer draft. */
  onAddToInput?: (text: string) => void;
  /**
   * Repos in this session (primary + attached). Together with `linkedPrs`
   * these form the PR targets; when more than one, a tab bar selects which PR
   * to show. Omit for single-repo callers (e.g. the Reviews drawer) — they
   * target the primary branch as before.
   */
  repos?: Array<{ repo: string; primary: boolean }>;
  /** PRs manually linked to the session (session.linkedPrs) — extra targets. */
  linkedPrs?: LinkedPrEntry[];
  /**
   * PRs the server discovered through the session link in their body footer
   * (`session.prs` entries with source "discovered") — the PRs this session
   * opened on branches it doesn't own. Same tabs as a linked PR, minus the
   * unlink affordance: the link is derived from the PR itself, not stored.
   */
  discoveredPrs?: LinkedPrEntry[];
  /** The session's PRs with their last known state (session.prs), so the
   *  target picker can say how each one stands. */
  prRefs?: SessionPrRef[];
  /**
   * Preselect one of the targets — the PR chips in the Workspace strip, and
   * `repo#123` mentions in prose, open the Review tab on a specific PR. `seq`
   * is bumped per click so clicking the same chip again re-focuses it after
   * the user has switched tabs by hand. See lib/pr-focus.ts for the matching.
   */
  focusTarget?: PrFocus;
  /** Offer the "Link PR" affordance (session Review tab; off in the Reviews drawer). */
  linkable?: boolean;
  /**
   * WebSocket sender. When provided, selecting text in the PR info column shows a
   * "Send to session" popover that delivers the selection + a message to this PR's
   * session (via a `prompt` message — the server steers/queues if it's busy).
   */
  send?: (msg: WSClientMessage) => void;
  /** Agent-published walkthrough (session.walkthrough) — rendered at the top
   *  of the info column; its mirrored section is stripped from the PR body. */
  walkthrough?: SessionWalkthrough;
  /**
   * Allow in-place edit mode (@pierre/diffs edit) on the review canvas's diff.
   * Only meaningful for callers whose session backs the shown PR with a live
   * worktree; carries the same agent-idle gate as the Changes tab (edits and
   * agent writes must not race). Linked/discovered PRs and session-less
   * previews stay read-only regardless.
   */
  editGate?: boolean;
  /** Session-less PR target; uses the same canvas with repo+branch APIs. */
  previewTarget?: { repo: string; branch: string };
  /** Live sessions list; tells the panel whether the hosting session runs. */
  sessions?: UnifiedSession[];
  /** Open a new session tab in the PR's workspace. Existing sessions are
   * already the tabs above the panel, so this is the only session action. */
  onStartSession?: () => void;
  /** Host the session action in surrounding workspace chrome. `undefined`
   * keeps it in this PR toolbar for standalone review views. */
  sessionActionTarget?: HTMLElement | null;
  /** Open another PR in this panel — used by the stack map to move between
   *  layers in-app. Without it the layer rows still link, just via a full
   *  page load. */
  onOpenPr?: (repo: string, branch: string) => void;
  /** WS handler hook — resets the new-session form on server errors. */
  addHandler?: (handler: (msg: WSServerMessage) => void) => () => void;
  /** The surrounding review header already offers the workspace summary.
   * Keep this panel's metadata rail only when it stacks for a narrow canvas. */
  hideWideOverviewRail?: boolean;
  /** Controlled page for hosts that preserve Review state outside the panel. */
  page?: PrReviewPage;
  onPageChange?: (page: PrReviewPage) => void;
  /** Move file controls into the identity row and omit the secondary row. */
  compactToolbar?: boolean;
  /** Legacy caller hint; Review now keeps its desktop top inset either way. */
  flushToolbarTop?: boolean;
}

/** A PR manually linked to the session (mirrors session.linkedPrs entries). */
export interface LinkedPrEntry {
  repo: string;
  branch: string;
  number?: number;
  url?: string;
  title?: string;
}

const NO_LINKED_PRS: LinkedPrEntry[] = [];

/** A merged PR's link hands over to production once the merge is deployed. */
function stagingLabel(staging: { production?: boolean }): string {
  return staging.production
    ? "Open in production"
    : "Open the preview environment";
}

export function PrPanel({
  sessionId,
  phoneNavigation,
  onOpenSession,
  openSessionLabel = "Open workspace",
  onAddToInput,
  repos,
  linkedPrs,
  discoveredPrs,
  prRefs,
  focusTarget,
  linkable,
  send: sendProp,
  walkthrough,
  editGate,
  previewTarget,
  sessions,
  onStartSession,
  sessionActionTarget,
  onOpenPr,
  addHandler: addHandlerProp,
  hideWideOverviewRail = false,
  page: controlledPage,
  onPageChange,
  compactToolbar = false,
}: Props) {
  // A review opens on its files: fetch the diff highlighter alongside the
  // pull request (lib/diff-highlighter.ts).
  useEffect(() => {
    void preloadDiffHighlighter();
  }, []);
  const sessionSocket = useOptionalSessionSocket();
  const send = sendProp ?? sessionSocket?.send;
  const addHandler = addHandlerProp ?? sessionSocket?.addHandler;
  // Local copy of the linked-PR list so link/unlink applies instantly; the
  // sessions list catches up on its next refresh.
  const [linkedLocal, setLinkedLocal] = useState<LinkedPrEntry[] | null>(null);
  // One identity for "no linked PRs", or the `targets` memo below re-runs on
  // every render for the (common) session with none.
  const linked = linkedLocal ?? linkedPrs ?? NO_LINKED_PRS;
  const [targetPickerOpen, setTargetPickerOpen] = useState(false);
  const targets = dedupeTargets([
    ...(previewTarget
      ? [
          {
            key: `preview:${previewTarget.repo}:${previewTarget.branch}`,
            repo: previewTarget.repo,
            branch: previewTarget.branch,
            primary: true,
            label: previewTarget.repo,
          },
        ]
      : (repos ?? []).map((r) => ({
          key: r.repo,
          repo: r.repo,
          primary: r.primary,
          label: r.repo,
        }))),
    ...linked.map((lp) => ({
      key: `${lp.repo} ${lp.branch}`,
      repo: lp.repo,
      branch: lp.branch,
      number: lp.number,
      linked: true,
      label: lp.number
        ? `${repoLabel(lp.repo)} #${lp.number}`
        : `${repoLabel(lp.repo)}:${lp.branch}`,
    })),
    // Last, so an explicit link (which owns the unlink affordance) wins the
    // dedupe over the same PR discovered from its body footer.
    ...(previewTarget ? [] : (discoveredPrs ?? [])).map((dp) => ({
      key: `${dp.repo} ${dp.branch}`,
      repo: dp.repo,
      branch: dp.branch,
      number: dp.number,
      discovered: true,
      label: dp.number
        ? `${repoLabel(dp.repo)} #${dp.number}`
        : `${repoLabel(dp.repo)}:${dp.branch}`,
    })),
  ]);
  const [activeKey, setActiveKey] = useState<string | undefined>(
    () => (targets.find((t) => t.primary) ?? targets[0])?.key,
  );
  const active = targets.find((t) => t.key === activeKey) ?? targets[0];
  const loadTargetKey = previewTarget
    ? `preview:${previewTarget.repo}:${previewTarget.branch}`
    : active?.key || sessionId;
  // Scalars rather than the per-render preview object: usePrData takes these
  // as primitive props, so its effect dependencies only change when the
  // preview target actually changes.
  const previewRepo = previewTarget?.repo;
  const previewBranch = previewTarget?.branch;
  // `#5528` in a PR body or review comment means a PR in the repo THIS panel is
  // showing — which is the attached repo's, not the session's, when the strip
  // is on a sibling PR. Only fall back to the surrounding surface's repo.
  const contextRepo = useMarkdownRepo();
  const markdownRepo = previewTarget?.repo || active?.repo || contextRepo;
  const [pending, setPending] = useState<PendingComment[]>([]);
  const [reviewOpen, setReviewOpen] = useState(false);
  const [selectedReviewEvent, setReviewEvent] =
    useState<ReviewEvent>("APPROVE");
  // Only the dialog's opening value and what it hands back on close. The live
  // field lives in FinishReviewDialog: a keystroke here would re-render every
  // mounted file of the diff behind it.
  const [summaryDraft, setSummaryDraft] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [reviewError, setReviewError] = useState<string | null>(null);
  const [mergeError, setMergeError] = useState<string | null>(null);
  const [closing, setClosing] = useState(false);
  const [confirmClose, setConfirmClose] = useState(false);
  const [closeError, setCloseError] = useState<string | null>(null);
  const [markingReady, setMarkingReady] = useState(false);
  const [autoMergeBusy, setAutoMergeBusy] = useState(false);
  const { copy: copyPrLink } = useCopy();
  // Merging is a separate decision from approving, so it starts off: the
  // reviewer opts into it, and the primary action stays "Approve".
  const [mergeAfterReview, setMergeAfterReview] = useState(false);
  /**
   * The review is two places, not six tabs: Overview (the conversation and the
   * PR's metadata) and Files changed (the code). `codeView` is which lens the
   * code page uses, held apart from the page so a trip to Overview and back
   * never re-triggers guide or code-flow generation.
   */
  const [localPage, setLocalPage] = useState<PrReviewPage>("files");
  // Review has GitHub's four pages: Commits and Checks are places rather
  // than rollups in the Overview rail.
  const phoneLayout = useIsPhone();
  const page = controlledPage ?? localPage;
  const setPage = (next: PrReviewPage) => {
    setLocalPage(next);
    onPageChange?.(next);
  };
  const [codeView, setCodeView] = useState<"all" | "guide" | "flow">("all");
  const [diffSource, setDiffSource] = useState<DiffSource>("pull-request");
  const worktreeAvailable =
    !!sessionId && !previewTarget && !active?.linked && !active?.discovered;
  const sessionRunning = !!sessions?.find((session) => session.id === sessionId)
    ?.isRunning;
  useEffect(() => setDiffSource("pull-request"), [loadTargetKey]);
  /** A check chip elsewhere in the app asked for the checks (focusTarget). */
  const [focusChecksSeq, setFocusChecksSeq] = useState(0);
  // A PR chip or prose link can request a target before session PRs arrive.
  // Apply each request once after both the page setters and targets exist.
  const focusApplied = useRef<{ target?: number; checks?: number }>({});
  const applyFocusTarget = useEffectEvent(() => {
    if (!focusTarget) return;
    const { seq } = focusTarget;
    if (focusTarget.repo && focusApplied.current.target !== seq) {
      const match = matchFocusTarget(targets, focusTarget);
      if (match) {
        focusApplied.current.target = seq;
        setActiveKey(match.key);
      }
    }
    if (focusTarget.view === "checks" && focusApplied.current.checks !== seq) {
      focusApplied.current.checks = seq;
      if (!phoneLayout) {
        setPage("checks");
        return;
      }
      setPage("overview");
      setFocusChecksSeq((prev) => prev + 1);
    }
  });
  useEffect(() => {
    applyFocusTarget();
  }, [focusTarget?.seq, targets]);
  /** A file picked on Overview, waiting for the code page to have its diff. */
  const [pendingReveal, setPendingReveal] = useState<string | null>(null);
  // Rendering preferences are shared with sidebar Changes, so choosing wrap,
  // split view, highlighting or a theme in either viewer updates the other.
  const codeDisplaySettings = useCodeDisplaySettings(
    phoneLayout ? "unified" : "split",
  );
  const {
    diffStyle,
    wrapLines,
    structuralHighlighting,
    showFileStats,
    codeTheme,
  } = codeDisplaySettings;
  const organizationSettings = useCodeOrganizationSettings("tree");
  const { grouping, fileListMode, fileOrder, sortDirection, hideReviewed } =
    organizationSettings;
  // GitHub's per-viewer "Viewed" file state for the shown PR (review canvas
  // checkboxes). Keyed so a stale PR's set never leaks onto the next one.
  const [prViewed, setPrViewed] = useState<{
    key: string;
    prId: string;
    viewed: ReadonlySet<string>;
    /** Viewed earlier, then changed by later commits (GitHub's DIRTY). */
    changed: ReadonlySet<string>;
  } | null>(null);
  const prViewedRef = useRef(prViewed);
  useLayoutEffect(() => {
    prViewedRef.current = prViewed;
  }, [prViewed]);
  const rootRef = useRef<HTMLDivElement | null>(null);
  /**
   * The rail collapses on the panel's own width, not the viewport's. In the
   * workspace this panel is flanked by the sidebar and the workspace panel, so
   * it is around 990px inside a 1440px window and `phone:` (a viewport query)
   * never fires for it. Below the threshold the rail stacks above the
   * conversation instead of sitting beside it.
   */
  const [rootEl, setRootEl] = useState<HTMLDivElement | null>(null);
  const [diffControlsTarget, setDiffControlsTarget] =
    useState<HTMLDivElement | null>(null);
  const [worktreeToolbarTarget, setWorktreeToolbarTarget] =
    useState<HTMLDivElement | null>(null);
  const [railStacked, setRailStacked] = useState(false);
  const [mergeStatusOpen, setMergeStatusOpen] = useState(false);
  const [headerCompact, setHeaderCompact] = useState(
    () => window.matchMedia("(max-width: 720px)").matches,
  );
  const setRoot = (el: HTMLDivElement | null) => {
    rootRef.current = el;
    setRootEl(el);
  };
  useEffect(() => {
    if (!rootEl || typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(([entry]) => {
      setRailStacked(entry.contentRect.width < 880);
      setHeaderCompact(entry.contentRect.width < 640);
    });
    observer.observe(rootEl);
    return () => observer.disconnect();
  }, [rootEl]);
  const loadRepo = active?.repo;
  const loadBranch = active?.branch;
  const loadLinked = active?.linked;
  const showingGuide = page === "files" && codeView === "guide";
  // The guide's sections are the one AI grouping of a PR: the Guide lens,
  // the grouped Changes view and the file tree all read them.
  const wantGuide =
    showingGuide ||
    (page === "files" && codeView === "all" && grouping === "ai");
  const showingFlow = page === "files" && codeView === "flow";
  const shipResource = useSessionShipResource(sessionId ?? "", {
    enabled: !!sessionId && !previewTarget,
  });
  const localReviewOnly =
    shipResource.data?.available === true &&
    shipResource.data.mode === "direct" &&
    shipResource.data.checkout === "worktree" &&
    !shipResource.data.openPr;
  const {
    pr,
    git,
    setGit,
    diff,
    diffOutOfDate,
    diffLoadPolicy,
    loading,
    loadError,
    loadRateLimited,
    diffLoading,
    diffError,
    load,
    retryPr,
    retryDiff,
    currentGuide,
    guideLoading,
    guideFailed,
    loadGuide,
    codeFlowKey,
    codeFlow,
    codeFlowLoading,
    codeFlowError,
    prPatchVersion,
    refreshCodeFlow,
    resetCodeFlowError,
    reviewThreads,
    activeLoadTargetRef,
  } = usePrData({
    sessionId,
    loadTargetKey,
    previewRepo,
    previewBranch,
    loadRepo,
    loadBranch,
    loadLinked,
    addHandler,
    wantGuide,
    showingFlow,
    onCodeViewChange: setCodeView,
    onTargetReset: () => {
      setPending([]);
      setReviewOpen(false);
      setPrViewed(null);
    },
  });
  const auth = useAuthStatus();
  const currentUser = useCurrentUser();
  const people = usePeople();
  const viewerLogin =
    auth?.login ??
    people.find(
      (person) => person.name.toLowerCase() === currentUser.toLowerCase(),
    )?.github;
  const canGiveVerdict = canGiveReviewVerdict(
    providerFromUrl(pr?.url).key,
    pr?.author,
    viewerLogin,
  );
  const reviewEvent = allowedReviewEvent(selectedReviewEvent, canGiveVerdict);
  const [confirmMerge, mergeConfirmation] = useConfirm();
  const mergeKey = deferredMergeKey(pr?.url);
  const mergePhase = useDeferredMergePhase(mergeKey);
  const merging = mergePhase === "running";
  const mergeScheduled = mergePhase === "scheduled";

  // Inline comments don't post one-by-one — they accumulate as pending and ship
  // together when the reviewer finishes the review (the provider's native flow).
  // Both are stable: they ride diffOptions into every mounted file row, so a new
  // identity here re-renders the whole diff.
  const handleAddPending = async (target: CommentTarget, text: string) => {
    setPending((prev) => [...prev, { ...target, text, id: randomUUID() }]);
  };

  const handleRemovePending = (id: string) => {
    setPending((prev) => prev.filter((c) => c.id !== id));
  };

  function handleFixChecks(summary: string) {
    if (!send || !pr) return;
    send({
      type: "prompt",
      sessionId,
      user: getCurrentUser(),
      content: `Investigate the failing checks on PR #${pr.number}, fix the failures, run the relevant tests, commit the changes, and push them.`,
    });
    setSummaryDraft(summary);
    setReviewError(null);
    setMergeAfterReview(false);
    setReviewOpen(false);
    toast("Fixing checks…");
  }

  async function handleSubmitReview(summary: string) {
    if (submitting) return;
    const actionTargetKey = loadTargetKey;
    if (pending.length === 0 && !summary.trim() && reviewEvent !== "APPROVE") {
      setReviewError("Add a comment or a summary first");
      return;
    }
    setSubmitting(true);
    setReviewError(null);
    try {
      const payload = {
        user: getCurrentUser(),
        event: reviewEvent,
        summary: summary.trim() || undefined,
        repo: active?.repo,
        branch: active?.branch,
        comments: pending.map((comment) => ({
          text: comment.text,
          path: comment.path,
          line: comment.endLine,
          startLine:
            comment.startLine !== comment.endLine
              ? comment.startLine
              : undefined,
          side: comment.side === "deletions" ? "LEFT" : "RIGHT",
        })),
      } satisfies Parameters<typeof submitPrReviewApi>[1];
      await (previewTarget
        ? submitPrPreviewReviewApi(
            previewTarget.repo,
            previewTarget.branch,
            payload,
          )
        : submitPrReviewApi(sessionId, payload));
      let merged = false;
      if (reviewEvent === "APPROVE" && mergeAfterReview) {
        try {
          if (previewTarget) {
            await mergePrPreviewApi(
              previewTarget.repo,
              previewTarget.branch,
              "squash",
            );
          } else {
            await mergePrApi(sessionId, "squash", active?.repo, active?.branch);
          }
          merged = true;
        } catch (error) {
          toast(
            mergeFailedMessage(
              pr?.number,
              errorMessage(error, "unknown error"),
            ),
            { variant: "error" },
          );
          setMergeError(
            `Review approved, but merge failed: ${errorMessage(error, "unknown error")}`,
          );
        }
      }
      if (actionTargetKey === activeLoadTargetRef.current) {
        setPending([]);
        setSummaryDraft("");
        setReviewOpen(false);
        setReviewEvent("APPROVE");
        setMergeAfterReview(false);
        toast(merged ? "Approved and merged" : "Review submitted");
        await load(true);
      }
    } catch (error) {
      if (actionTargetKey === activeLoadTargetRef.current) {
        setReviewError(errorMessage(error, "Failed to submit review"));
      }
    }
    setSubmitting(false);
  }

  function handleMerge() {
    if (!mergeKey) return;
    if (mergePhase === "scheduled") {
      cancelDeferredMergeByKey(mergeKey);
      return;
    }
    if (mergePhase !== "idle" || !pr || !canMergeAfterReview) return;
    const actionTargetKey = loadTargetKey;
    confirmMerge({
      title: `Merge #${pr.number}?`,
      description: `Squash “${pr.title}” into ${pr.baseRefName}.${checkSummary.pending ? " Some checks are still running." : ""}${pending.length ? " Pending review comments will not be submitted." : ""}`,
      confirmLabel: "Squash and merge",
      onConfirm: () => {
        if (actionTargetKey !== activeLoadTargetRef.current) return;
        setMergeError(null);
        const prNumber = pr.number;
        scheduleDeferredMerge(mergeKey, async () => {
          try {
            await callMerge({});
            if (actionTargetKey === activeLoadTargetRef.current)
              await load(true);
          } catch (error) {
            // Toast even after the person moved on: the merge still ran.
            toast(
              mergeFailedMessage(
                prNumber,
                errorMessage(error, "unknown error"),
              ),
              { variant: "error" },
            );
            if (actionTargetKey === activeLoadTargetRef.current)
              setMergeError(errorMessage(error, "Merge failed"));
          }
        });
      },
    });
  }

  /** Squash-merge this PR, or change its auto-merge, on the host. */
  function callMerge(options: MergeOptions) {
    return previewTarget
      ? mergePrPreviewApi(
          previewTarget.repo,
          previewTarget.branch,
          "squash",
          options,
        )
      : mergePrApi(sessionId, "squash", active?.repo, active?.branch, options);
  }

  // Auto-merge is a setting on the host's side, not a merge we hold: it
  // takes effect at once and the person can turn it off again, so there is
  // no confirm and no undo window.
  async function handleAutoMerge(enable: boolean) {
    if (autoMergeBusy || !pr) return;
    const actionTargetKey = loadTargetKey;
    const prNumber = pr.number;
    setAutoMergeBusy(true);
    setMergeError(null);
    try {
      const result = await callMerge({
        mode: enable ? "auto" : "disable-auto",
      });
      toast(
        !enable
          ? `Auto-merge off for #${prNumber}`
          : result.merged
            ? `Merged #${prNumber}`
            : `#${prNumber} will merge when ready`,
      );
      if (actionTargetKey === activeLoadTargetRef.current) await load(true);
    } catch (error) {
      if (actionTargetKey === activeLoadTargetRef.current)
        setMergeError(
          errorMessage(
            error,
            enable
              ? "Couldn’t turn on auto-merge"
              : "Couldn’t cancel auto-merge",
          ),
        );
    }
    setAutoMergeBusy(false);
  }

  // Force merge goes around branch protection with the viewer's own rights,
  // so it names what it bypasses, pins the head the person looked at, and
  // keeps the same undo window as a plain merge.
  function handleForceMerge(bypasses: string[]) {
    if (!mergeKey || mergePhase !== "idle" || !pr) return;
    const actionTargetKey = loadTargetKey;
    const prNumber = pr.number;
    const headSha = pr.headRefOid;
    const bypassing = bypasses.length
      ? `, skipping ${bypasses.join(", ")}`
      : "";
    confirmMerge({
      title: `Force merge #${pr.number}?`,
      description: `Squash into ${pr.baseRefName} now${bypassing}, using your ${provider.name} permissions.`,
      confirmLabel: "Force merge",
      destructive: true,
      onConfirm: () => {
        if (actionTargetKey !== activeLoadTargetRef.current) return;
        setMergeError(null);
        scheduleDeferredMerge(mergeKey, async () => {
          try {
            await callMerge({ mode: "admin", headSha });
            if (actionTargetKey === activeLoadTargetRef.current)
              await load(true);
          } catch (error) {
            toast(
              mergeFailedMessage(
                prNumber,
                errorMessage(error, "unknown error"),
              ),
              { variant: "error" },
            );
            if (actionTargetKey === activeLoadTargetRef.current)
              setMergeError(errorMessage(error, "Force merge failed"));
          }
        });
      },
    });
  }

  async function handleClose() {
    if (!confirmClose) {
      setConfirmClose(true);
      setCloseError(null);
      setTimeout(() => setConfirmClose(false), 4000);
      return;
    }
    setConfirmClose(false);
    setClosing(true);
    setCloseError(null);
    const actionTargetKey = loadTargetKey;
    try {
      if (previewTarget) {
        await closePrPreviewApi(previewTarget.repo, previewTarget.branch);
      } else {
        await closePrApi(sessionId, active?.repo, active?.branch);
      }
      if (actionTargetKey === activeLoadTargetRef.current) await load(true);
    } catch (error) {
      if (actionTargetKey === activeLoadTargetRef.current) {
        setCloseError(errorMessage(error, "Failed to close pull request"));
      }
    }
    setClosing(false);
  }

  async function handleMarkReady() {
    if (markingReady) return;
    setMarkingReady(true);
    setMergeError(null);
    const actionTargetKey = loadTargetKey;
    try {
      if (previewTarget) {
        await markPrPreviewReadyApi(previewTarget.repo, previewTarget.branch);
      } else {
        await markPrReadyApi(sessionId, active?.repo, active?.branch);
      }
      if (actionTargetKey === activeLoadTargetRef.current) {
        toast("Marked ready for review");
        await load(true);
      }
    } catch (error) {
      if (actionTargetKey === activeLoadTargetRef.current) {
        setMergeError(errorMessage(error, "Failed to mark ready for review"));
      }
    }
    setMarkingReady(false);
  }

  // Roll the per-check list up into headline counts, and split deployments
  // (Vercel previews & friends) from CI checks — failing and running entries
  // sort first within each group.
  const checkSummary = (() => {
    const checks = pr?.checks || [];
    const s = summarize(checks);
    const rank = (c: PrCheck) => {
      const cls = checkClass(c.status, c.conclusion);
      return cls === "check-failure"
        ? 0
        : cls === "check-pending"
          ? 1
          : cls === "check-success"
            ? 3
            : 2;
    };
    const sorted = [...checks].sort((a, b) => rank(a) - rank(b));
    return {
      ...s,
      deployments: sorted.filter(isDeployment),
      checks: sorted.filter((c) => !isDeployment(c)),
    };
  })();

  const bodyHtml = (() => {
    if (!pr?.body) return "";
    // The mirrored walkthrough section is for GitHub readers; here
    // WalkthroughCard renders the real thing, so drop the mirror.
    const stripped = pr.body
      .replace(
        /<!-- opensession:walkthrough -->[\s\S]*?<!-- \/opensession:walkthrough -->/,
        "",
      )
      .trim();
    // A PR body is PR prose like its comments: the same `<details>` blocks,
    // `<img>` screenshots and bot markup, rendered by the same allowlist.
    return stripped
      ? renderPrCommentMarkdown(stripped, { repo: markdownRepo })
      : "";
  })();
  const provider = providerFromUrl(pr?.url);
  // Host capability gating: absent (GitHub, older cache entries) means all
  // true, so nothing GitHub-shaped ever disappears. code.storage payloads
  // carry an explicit set (no checks/reviewers/comments/viewed state/stacks).
  const caps = prCapabilities(pr?.capabilities);

  // A file picked anywhere but the code itself (the Overview rail, a code-flow
  // location) has to wait: the code page may not be mounted yet, and its diff
  // loads on its own clock. Park the path and let the effect below spend it
  // once both are true, rather than revealing into a tree that isn't there.
  const scrollToFile = (path: string) => {
    if (page === "files" && codeView !== "flow") {
      revealDiffFile(rootRef.current, path);
      return;
    }
    setPage("files");
    if (codeView === "flow") setCodeView("all");
    setPendingReveal(path);
  };
  useEffect(() => {
    if (
      !pendingReveal ||
      page !== "files" ||
      codeView === "flow" ||
      !diff?.patch
    )
      return;
    const frame = requestAnimationFrame(() =>
      requestAnimationFrame(() => {
        revealDiffFile(rootRef.current, pendingReveal);
        setPendingReveal(null);
      }),
    );
    return () => cancelAnimationFrame(frame);
  }, [pendingReveal, page, codeView, diff?.patch]);

  // Changed images render as pictures, served from the repo at the PR's head
  // (new side) / base (old side) refs through the pr-image endpoint.
  const prBase = pr?.baseRefName;
  const prHead = pr?.headRefName;
  const activeRepoId = active?.repo;
  const prImageSrcs = (file: FileDiffMetadata) => {
    const src = (ref: string, p: string) =>
      `${API_BASE}/pr-image?${activeRepoId ? `repo=${encodeURIComponent(activeRepoId)}&` : ""}ref=${encodeURIComponent(ref)}&path=${encodeURIComponent(p)}`;
    return {
      oldSrc: prBase ? src(prBase, file.prevName || file.name) : undefined,
      newSrc: prHead ? src(prHead, file.name) : undefined,
    };
  };
  // The pr-image endpoint serves blobs through the GitHub API — on hosts
  // without it, image files fall back to the plain binary-diff placeholder.
  const imageSrcs = caps.images ? prImageSrcs : undefined;
  const fileActions = (() => {
    const ref = pr?.headRefOid || pr?.headRefName;
    const prUrl = pr?.url;
    return {
      providerName: provider.name,
      url: (file: FileDiffMetadata) => {
        if (provider.key !== "github" || !prUrl || !ref) return null;
        try {
          const url = new URL(prUrl);
          url.pathname = `${url.pathname.replace(/\/pull\/\d+.*$/, "")}/blob/${encodeURIComponent(ref)}/${file.name
            .split("/")
            .map(encodeURIComponent)
            .join("/")}`;
          url.search = "";
          url.hash = "";
          return url.toString();
        } catch {
          return null;
        }
      },
      loadContents:
        provider.key === "github" && ref
          ? (file: FileDiffMetadata) =>
              fetchPrFile(activeRepoId, ref, file.name)
          : undefined,
    };
  })();

  // In-place edit mode on the review canvas. Only targets backed by one of the
  // session's own worktrees qualify (primary/attached repos — their worktree is
  // the PR's head branch); linked/discovered PRs live on branches this session
  // doesn't have checked out, so they stay read-only. Saves only touch the
  // worktree — the PR diff won't reflect them until they're committed and
  // pushed — so saved files accumulate into a "tell the agent" note that asks
  // it to commit them on this branch.
  const [handEdited, setHandEdited] = useState<string[]>([]);
  useEffect(() => setHandEdited([]), [sessionId, activeRepoId]);
  const worktreeEditable =
    !!editGate && !previewTarget && !!active && !active.branch;
  const editFile = worktreeEditable
    ? {
        load: (file: FileDiffMetadata, side: "new" | "base") =>
          fetchWorktreeFile(
            sessionId,
            side === "base" ? file.prevName || file.name : file.name,
            activeRepoId,
            side,
          ),
        save: async (path: string, content: string) => {
          await saveWorktreeFile(sessionId, path, content, activeRepoId);
          setHandEdited((prev) =>
            prev.includes(path) ? prev : [...prev, path],
          );
          // The diff column is the PR's committed state, so it can't show
          // the edit yet — but the divergence strip's dirty state can.
          void fetchGitStatus(sessionId, activeRepoId)
            .then((g) => setGit(g))
            .catch(() => {});
        },
      }
    : undefined;
  const tellAgentAboutEdits = () => {
    if (!send || !handEdited.length) return;
    const list = handEdited.map((p) => `- \`${p}\``).join("\n");
    send({
      type: "prompt",
      sessionId,
      user: getCurrentUser(),
      content:
        `${getCurrentUser()} hand-edited these files directly in the worktree via the review tab editor` +
        `${activeRepoId ? ` (${activeRepoId} repo)` : ""}:\n\n${list}\n\n` +
        `Review the edits, keep them (don't revert them unless they're clearly broken), and commit + push them on this branch so the pull request picks them up.`,
    });
    setHandEdited([]);
  };

  // GitHub "Viewed" state: fetched per PR (and refetched when the head moves,
  // since a push flips changed files to DIRTY = unviewed on GitHub's side).
  // Hosts without viewed state never fetch — prViewed stays unset, so the
  // checkboxes stay hidden.
  const viewedKey = diff ? `${activeRepoId || "pr"}#${diff.number}` : null;
  const viewedPrNumber = diff?.number;
  useEffect(() => {
    if (!caps.viewedState || !viewedKey || viewedPrNumber === undefined) return;
    let live = true;
    fetchPrViewedFiles(activeRepoId, viewedPrNumber, getCurrentUser())
      .then((res) => {
        if (!live) return;
        setPrViewed({
          key: viewedKey,
          prId: res.prId,
          viewed: new Set(res.viewed),
          changed: new Set(res.changed ?? []),
        });
      })
      .catch(() => {
        // Leave prViewed unset — checkboxes just stay hidden for this PR.
      });
    return () => {
      live = false;
    };
  }, [
    viewedKey,
    viewedPrNumber,
    diff?.headRefOid,
    activeRepoId,
    caps.viewedState,
  ]);

  // Hosts without per-viewer viewed state (code.storage) keep review marks in
  // this browser instead, so progress tracking works on every review.
  const localReview = useLocalReviewedFiles(
    !caps.viewedState && viewedKey ? `pr:${viewedKey}` : null,
    diff?.patch ?? "",
  );
  const setReviewed = (paths: string[], next: boolean) => {
    if (!paths.length) return;
    if (!caps.viewedState) {
      localReview.setReviewed(paths, next);
      return;
    }
    const info = prViewedRef.current;
    if (!info) return;
    const apply = (
      state: NonNullable<typeof prViewed>,
      add: boolean,
    ): NonNullable<typeof prViewed> => {
      const viewed = new Set(state.viewed);
      const changed = new Set(state.changed);
      for (const path of paths) {
        if (add) viewed.add(path);
        else viewed.delete(path);
        changed.delete(path);
      }
      return { ...state, viewed, changed };
    };
    // Optimistic: flip locally, put the previous state back if GitHub
    // rejects the mutation.
    setPrViewed(apply(info, next));
    void setPrFilesViewed(
      activeRepoId,
      info.prId,
      paths,
      next,
      getCurrentUser(),
    ).catch(() => {
      setPrViewed((prev) => (prev && prev.key === info.key ? info : prev));
      toast("Couldn't update review progress on GitHub");
    });
  };
  const handleToggleViewed = (path: string, next: boolean) =>
    setReviewed([path], next);

  function handleLinked(all: LinkedPrEntry[], justLinked: LinkedPrEntry) {
    setLinkedLocal(all);
    setActiveKey(`${justLinked.repo} ${justLinked.branch}`);
  }

  async function handleUnlink(target: PrTarget) {
    if (!target.branch) return;
    try {
      const result = await unlinkPrApi(sessionId, target.repo, target.branch);
      setLinkedLocal(result.all);
      if (activeKey === target.key) {
        setActiveKey(
          (targets.find((candidate) => candidate.primary) ?? targets[0])?.key,
        );
      }
      toast("PR unlinked");
    } catch (error) {
      toast(errorMessage(error, "Couldn't unlink the PR"));
    }
  }

  // Tab bar across the top: one tab per PR (primary repo, attached repos,
  // linked PRs) plus the link affordance. With a single target the bar
  // disappears and "Link PR" moves into the actions row instead.
  // Starting a session opens a new tab in the PR's workspace with the composer
  // at the bottom. Existing sessions are the tabs above, so there is no list.
  const sessionActionLabel = "New session";
  const sessionActionButton = onStartSession ? (
    sessionActionTarget === undefined ? (
      <Button
        variant="default"
        icon={<IconPlus size={20} />}
        onClick={onStartSession}
      >
        {sessionActionLabel}
      </Button>
    ) : (
      <Tooltip label={sessionActionLabel}>
        <Button
          variant="ghost"
          size="md"
          xstyle={styles.noFlex}
          aria-label={sessionActionLabel}
          icon={<IconPlus size={22} />}
          onClick={onStartSession}
        />
      </Tooltip>
    )
  ) : null;

  const files = pr?.files ?? NO_PR_FILES;
  const reviewedFiles = !caps.viewedState
    ? localReview.reviewed
    : prViewed?.key === viewedKey
      ? prViewed.viewed
      : undefined;
  const changedFiles = !caps.viewedState
    ? localReview.changed
    : prViewed?.key === viewedKey
      ? prViewed.changed
      : undefined;
  const reviewFiles = (() => {
    const visible =
      hideReviewed && reviewedFiles
        ? files.filter((file) => !reviewedFiles.has(file.path))
        : [...files];
    if (fileOrder === "pull-request")
      return sortDirection === "asc" ? visible : visible.reverse();
    const direction = sortDirection === "asc" ? 1 : -1;
    return visible.sort((left, right) => {
      const result =
        fileOrder === "changes"
          ? left.additions + left.deletions - right.additions - right.deletions
          : left.path.localeCompare(right.path);
      return (result || left.path.localeCompare(right.path)) * direction;
    });
  })();

  // Slicing the patch per section walks every byte of it, so it cannot run on
  // renders it has nothing to do with — while the guide is the open lens, that
  // would be once per keystroke in the review summary.
  const patchByFile = diff?.patch ? splitPatchByFile(diff.patch) : null;
  const guideSections =
    currentGuide && patchByFile
      ? sectionsForFiles(currentGuide, patchByFile)
      : [];
  // One grouping for the whole page: the guide's sections once written, and
  // file roles until then, so the tree and the diff never disagree.
  const groupsActive = showingGuide || grouping === "ai";
  const reviewGroups = !groupsActive
    ? undefined
    : guideSections.length
      ? guideSections.map(({ title, files: paths }) => ({
          title,
          files: paths,
        }))
      : ruleGroups(files.map((file) => file.path));
  const groupsFromGuide = groupsActive && guideSections.length > 0;
  // j/k and "next unreviewed" walk files in the order the groups show them.
  const orderedReviewFiles = reviewGroups
    ? (() => {
        const byPath = new Map(reviewFiles.map((file) => [file.path, file]));
        const ordered = reviewGroups.flatMap((group) =>
          group.files.flatMap((path) => {
            const file = byPath.get(path);
            if (!file) return [];
            byPath.delete(path);
            return [file];
          }),
        );
        return [...ordered, ...byPath.values()];
      })()
    : reviewFiles;
  const visibleFileOrder = orderedReviewFiles.map((file) => file.path);

  // Files an earlier head of this PR had that later commits removed. Tracked
  // per target while the panel is open, so a reviewer partway through sees
  // what disappeared rather than having it silently drop out of the list.
  const filesKey = files.map((file) => file.path).join("\0");
  const [removedFiles, setRemovedFiles] = useState<{
    target: string;
    known: string[];
    removed: string[];
  } | null>(null);
  if (pr && files.length && removedFiles?.known.join("\0") !== filesKey) {
    const current = files.map((file) => file.path);
    const now = new Set(current);
    const removed =
      removedFiles?.target === loadTargetKey
        ? [
            ...new Set([
              ...removedFiles.removed,
              ...removedFiles.known.filter((path) => !now.has(path)),
            ]),
          ].filter((path) => !now.has(path))
        : [];
    setRemovedFiles({ target: loadTargetKey, known: current, removed });
  }
  const [showReviewThreads, setShowReviewThreads] = useState(true);
  const loadedThreads =
    reviewThreads?.key === loadTargetKey ? reviewThreads.threads : undefined;

  // Every diff on the code page is the same commentable surface; only the
  // patch it is handed differs (the whole PR, or one guide section). The React
  // Compiler keeps this options object stable so unrelated state changes do not
  // re-render every mounted file row.
  const diffOptions = diff && {
    diffStyle,
    controlsTarget: codeView === "all" ? diffControlsTarget : undefined,
    showViewedProgress: false,
    wrapLines,
    structuralHighlighting,
    showFileStats,
    codeTheme,
    visibleFileOrder,
    stickyFileHeaders: true,
    // Edge to edge on desktop: square file rows split by hairlines.
    flush: !phoneLayout,
    defaultExpandedFiles: diffLoadPolicy.defaultExpandedFiles,
    allowExpandAll: diffLoadPolicy.allowExpandAll,
    viewedFiles: reviewedFiles,
    changedFiles,
    onToggleViewed: handleToggleViewed,
    disabled: !canCommentOnReview(pr?.state, caps.reviewComments),
    disabledHint: !caps.reviewComments
      ? `Inline review comments aren't supported on ${provider.name}`
      : "This pull request is no longer open.",
    submitLabel: "Add to review",
    placeholder: `Comment on #${diff.number}, added to your pending review…`,
    pendingComments: pending,
    onRemovePending: handleRemovePending,
    reviewThreads: showReviewThreads ? loadedThreads : undefined,
    commentRepo: markdownRepo,
    onSubmit: handleAddPending,
    imageSrcs,
    fileActions,
    editFile,
  };

  const showBar = targets.length > 1;
  const targetPicker = showBar ? (
    <Popover.Root open={targetPickerOpen} onOpenChange={setTargetPickerOpen}>
      <Tooltip label="Switch review target">
        <Popover.Trigger
          render={
            <Button
              variant="ghost"
              size="sm"
              xstyle={styles.fit}
              aria-label={`Switch review target. Current: ${active?.label || "repository"}`}
              caret
            >
              <span {...stylex.props(styles.targetLabel)}>{active?.label}</span>
              {!headerCompact && (
                <span {...stylex.props(styles.keep, styles.faint)}>
                  +{targets.length - 1}
                </span>
              )}
            </Button>
          }
        />
      </Tooltip>
      <Popover.Popup
        side="bottom"
        align="start"
        initialFocus
        xstyle={styles.targetPopup}
      >
        <div {...stylex.props(styles.targetHeading)}>Review target</div>
        <div {...stylex.props(styles.targetList)}>
          {targets.map((target) => {
            const selected = target.key === active?.key;
            const origin = target.linked
              ? "Linked pull request"
              : target.discovered
                ? "Opened by this session"
                : target.primary
                  ? "Primary repo"
                  : "Attached repo";
            const ref = targetPrRef(target, prRefs);
            const status = ref?.state ? prStatusDisplay(ref) : undefined;
            return (
              <ListRow
                key={target.key}
                variant="bare"
                {...stylex.props(styles.targetRow, focusStyles.ringInset)}
                aria-current={selected ? "page" : undefined}
                onClick={() => {
                  setTargetPickerOpen(false);
                  setActiveKey(target.key);
                }}
              >
                {ref?.state && status ? (
                  <span
                    {...stylex.props(
                      styles.targetGlyph,
                      prStateText[status.tone],
                    )}
                  >
                    <PrStateIcon state={ref.state} isDraft={ref.isDraft} />
                  </span>
                ) : (
                  <IconBranches
                    size={20}
                    {...stylex.props(styles.keep, styles.dim)}
                  />
                )}
                <span {...stylex.props(styles.grow)}>
                  <span {...stylex.props(styles.targetName)}>
                    {target.label}
                  </span>
                  <span {...stylex.props(styles.targetDetail)}>
                    {status && (
                      <span {...stylex.props(prStateText[status.tone])}>
                        {status.label}
                      </span>
                    )}
                    {status && " · "}
                    {origin}
                  </span>
                </span>
                {selected && (
                  <IconCheck
                    size={20}
                    {...stylex.props(styles.keep, styles.fg)}
                  />
                )}
              </ListRow>
            );
          })}
        </div>
        {linkable && (
          <div {...stylex.props(styles.targetLink)}>
            <LinkPrControl sessionId={sessionId} onLinked={handleLinked} />
          </div>
        )}
      </Popover.Popup>
    </Popover.Root>
  ) : null;
  const switcher = showBar ? (
    <div {...stylex.props(prSeriesStyles.repoTabs)}>{targetPicker}</div>
  ) : null;

  const reviewState = [styles.grow1, compactToolbar && styles.canvasClearance];

  if (loading)
    return (
      <div {...stylex.props(styles.stateColumn)}>
        {phoneLayout && phoneNavigation && (
          <div {...stylex.props(styles.phoneNav)}>{phoneNavigation}</div>
        )}
        {switcher}
        <LoadingState xstyle={[reviewState, styles.loadingLift]}>
          <span {...stylex.props(styles.loadingText)}>
            Loading pull request…
          </span>
        </LoadingState>
      </div>
    );

  // A workspace that ships straight to its default branch has no PR to load,
  // so a GitHub failure must not hide its local review.
  if (loadError && !pr && !localReviewOnly)
    return (
      <div {...stylex.props(styles.stateColumn)}>
        {phoneLayout && phoneNavigation && (
          <div {...stylex.props(styles.phoneNav)}>{phoneNavigation}</div>
        )}
        {switcher}
        <EmptyState
          xstyle={reviewState}
          // A rate limit is a wait with a known end, not a failure, and the
          // panel reloads by itself when it lifts: no alarm, nothing to press.
          role={loadRateLimited ? "status" : "alert"}
          icon={
            loadRateLimited ? (
              <IconClock size={22} {...stylex.props(styles.dim)} />
            ) : (
              <IconX size={22} {...stylex.props(styles.red)} />
            )
          }
          title={
            loadRateLimited
              ? "GitHub rate limited"
              : "Couldn’t load pull request"
          }
          action={
            loadRateLimited ? undefined : (
              <Button size="sm" onClick={retryPr}>
                Try again
              </Button>
            )
          }
        >
          <span {...stylex.props(styles.pretty)}>{loadError}</span>
        </EmptyState>
      </div>
    );

  if (!pr) {
    const showWorktreeDiff =
      !!sessionId && !previewTarget && !active?.linked && !active?.discovered;
    // The branch's own changes are the review here, so they lead: a local
    // review whose line comments go to the agent. Shipping is the one action
    // this state offers, in the session's ship mode (Create PR, or Ship to
    // the default branch), and it sits in the bar rather than below the diff.
    return (
      <div
        {...sx(
          [styles.canvas, compactToolbar ? styles.canvasScroll : styles.clip],
          SELECTABLE,
        )}
        data-review-canvas="true"
      >
        <ReviewToolbar compact={compactToolbar}>
          <div {...stylex.props(styles.noPrBar)}>
            {phoneLayout && phoneNavigation}
            {targetPicker}
            {/* Shipping is what this state is for, so its actions lead
                before the shared diff controls. */}
            {showWorktreeDiff && !!send && (
              <ShipActions
                sessionId={sessionId}
                canSend={!!editGate}
                send={send}
              />
            )}
            {linkable && (
              <LinkPrControl sessionId={sessionId} onLinked={handleLinked} />
            )}
            {showWorktreeDiff && (
              <div
                ref={setWorktreeToolbarTarget}
                {...stylex.props(styles.toolbarSlot, styles.pushEnd)}
              />
            )}
          </div>
        </ReviewToolbar>
        {/* Match the PR-backed canvas: without a standing summary, content
            owns the scrollport and the toolbar stays outside it. With the
            summary, the shared outer scrollport lets its toolbar stick. */}
        <main
          {...stylex.props(
            styles.main,
            compactToolbar ? styles.mainVisible : styles.mainScroll,
          )}
        >
          {walkthrough && (
            <div {...stylex.props(styles.walkthrough)}>
              <WalkthroughCard walkthrough={walkthrough} />
            </div>
          )}
          {showWorktreeDiff ? (
            <div
              {...stylex.props(
                styles.worktreeDiff,
                compactToolbar
                  ? [styles.worktreeDiffCompact, styles.canvasClearance]
                  : styles.worktreeDiffCentred,
              )}
              data-no-pr-worktree-diff
            >
              <DiffPanel
                sessionId={sessionId}
                isRunning={sessionRunning}
                canSend={!!send && !!editGate}
                send={send ?? NOOP_SEND}
                toolbarTarget={worktreeToolbarTarget}
              />
            </div>
          ) : (
            <div {...stylex.props(styles.gitColumn)}>
              <PrCard title="Git status">
                <GitStatusRows
                  git={git}
                  pr={null}
                  sessionId={sessionId}
                  repo={active?.repo}
                  send={send}
                  onRefresh={load}
                />
              </PrCard>
            </div>
          )}
        </main>
      </div>
    );
  }

  // Bot bookkeeping comments are pure HTML markers — hide them, and strip
  // leading markers from real comments' previews.
  const comments = (pr.comments || []).filter(
    (c) => stripHtmlComments(c.body) && !isOutdatedReviewComment(c.body),
  );
  // The state reads in the app's own PR language rather than a badge of its
  // own: the glyph carries the colour (prStatusMark, the same green/yellow/
  // red/purple the sidebar row and the workspace rows paint) and the word
  // beside it stays coarse. That way the header agrees with the sidebar entry
  // for this PR, including the states a badge cannot show at all: a conflict,
  // or checks still running.
  const statusMark = prStatusMark({ ...pr, checks: checkSummary });
  // Running checks do not block a merge: the host still enforces required
  // checks, and waiting on a slow optional check should not hide the button.
  const canMergeAfterReview =
    pr.state === "OPEN" &&
    !pr.isDraft &&
    pr.mergeable !== "CONFLICTING" &&
    checkSummary.failed === 0;
  const choices = mergeChoices(pr, checkSummary, caps);
  const chooseMerge = (choice: MergeChoice) => {
    if (choice === "merge") handleMerge();
    else if (choice === "auto") void handleAutoMerge(true);
    else if (choice === "cancel-auto") void handleAutoMerge(false);
    else handleForceMerge(choices.bypasses);
  };
  // The green landing action beside Finish review in the phone Files pill
  // (desktop reaches it through the bar's Merge status): Ready on a draft, Auto-merge when that is the host's
  // way in, otherwise Merge, and Undo while a merge waits in its window. Merge
  // stays in the actions menu and on the overview too.
  const landAction = (xstyle: ButtonLayoutStyles, size?: "sm") =>
    pr.state !== "OPEN" ? null : pr.isDraft ? (
      <Button
        variant="soft"
        size={size}
        xstyle={xstyle}
        disabled={markingReady}
        onClick={handleMarkReady}
        title="Mark this pull request ready for review"
      >
        {markingReady ? "Marking…" : "Ready"}
      </Button>
    ) : mergeScheduled ? (
      <Button
        variant="soft"
        size={size}
        xstyle={xstyle}
        disabled={merging}
        onClick={handleMerge}
      >
        Undo
      </Button>
    ) : choices.primary === "auto" ? (
      <Button
        variant="success-strong"
        size={size}
        xstyle={xstyle}
        disabled={autoMergeBusy || merging}
        onClick={() => chooseMerge("auto")}
        title={MERGE_CHOICE_TITLE.auto}
      >
        {autoMergeBusy ? "Turning on…" : MERGE_CHOICE_SHORT.auto}
      </Button>
    ) : (
      <Button
        variant="success-strong"
        size={size}
        xstyle={xstyle}
        disabled={merging || !canMergeAfterReview}
        onClick={handleMerge}
        title={
          canMergeAfterReview
            ? MERGE_CHOICE_TITLE.merge
            : "Resolve conflicts and fix failing checks before merging"
        }
      >
        {merging ? "Merging…" : MERGE_CHOICE_SHORT.merge}
      </Button>
    );
  // The pill's other buttons already take the 44px touch height and a full
  // round; this one only has to hold its width.
  const phoneMergeAction = landAction(styles.keep);
  const reviewSubmitLabel =
    reviewEvent === "APPROVE"
      ? mergeAfterReview && canMergeAfterReview
        ? "Approve and merge"
        : "Approve"
      : reviewEvent === "REQUEST_CHANGES"
        ? "Request changes"
        : "Submit review";
  // Beside the conversation, the status leads the main column as a merge
  // box; stacked above it, the rail's own Status section already leads.
  const showMergeBox = !railStacked && !hideWideOverviewRail;
  const rail = (
    <ReviewRail
      xstyle={railStacked ? styles.fit : styles.railBeside}
      pr={pr}
      git={git}
      sessionId={sessionId}
      repo={active?.repo}
      provider={provider}
      caps={caps}
      checkSummary={checkSummary}
      send={send}
      onRefresh={load}
      onMerge={handleMerge}
      merging={merging}
      mergeScheduled={mergeScheduled}
      mergeError={mergeError}
      onMarkReady={handleMarkReady}
      markingReady={markingReady}
      merge={{
        primary: choices.primary,
        all: choices.all,
        onChoose: chooseMerge,
        busy: autoMergeBusy,
      }}
      onOpenFile={scrollToFile}
      onOpenFiles={() => setPage("files")}
      onStartSession={onStartSession}
      focusChecksSeq={focusChecksSeq}
      compact={railStacked}
      showStatus={!showMergeBox}
    />
  );
  const showComments = () => {
    setPage("overview");
    // The comments mount with the overview, a frame after the page switch.
    requestAnimationFrame(() =>
      document
        .getElementById(PR_COMMENTS_HEADING_ID)
        ?.scrollIntoView({ block: "start", behavior: "smooth" }),
    );
  };
  const renderMergeBox = (inPopover: boolean) => (
    <MergeBox
      inPopover={inPopover}
      status={{
        git,
        pr,
        sessionId,
        repo: active?.repo,
        send,
        onRefresh: load,
        onMerge: handleMerge,
        merging,
        mergeScheduled,
        onMarkReady: handleMarkReady,
        markingReady,
        merge: {
          primary: choices.primary,
          all: choices.all,
          onChoose: chooseMerge,
          busy: autoMergeBusy,
        },
      }}
      statusMark={statusMark}
      checks={checkSummary}
      showChecks={caps.checks}
      showApprovals={caps.reviewers}
      commentCount={comments.length}
      onShowChecks={() => {
        setMergeStatusOpen(false);
        setPage("overview");
        setFocusChecksSeq((prev) => prev + 1);
      }}
      onShowComments={() => {
        setMergeStatusOpen(false);
        showComments();
      }}
      error={mergeError}
    />
  );
  const mergeBox = showMergeBox ? renderMergeBox(false) : null;
  // GitHub's bar chip: the state as a glyph, and the whole merge box one
  // click away from either page.
  const mergeStatusLabel =
    pr.state === "MERGED"
      ? "Merged"
      : pr.state === "CLOSED"
        ? "Closed"
        : pr.isDraft
          ? "Draft"
          : "Merge status";
  const mergeStatusIcon = (
    <span {...stylex.props(styles.inlineFlex, statusMark.ink)}>
      <MergeStatusIcon pr={pr} tone={statusMark.tone} />
    </span>
  );
  const mergeStatus = (
    <Popover.Root open={mergeStatusOpen} onOpenChange={setMergeStatusOpen}>
      <Tooltip label={statusMark.label}>
        <Popover.Trigger
          render={
            <Button
              variant="default"

              xstyle={styles.keep}
              aria-label={headerCompact ? mergeStatusLabel : undefined}
              icon={mergeStatusIcon}
            >
              {headerCompact ? null : mergeStatusLabel}
            </Button>
          }
        />
      </Tooltip>
      <Popover.Popup
        side="bottom"
        align="end"
        sideOffset={6}
        initialFocus
        xstyle={styles.mergePopup}
      >
        {renderMergeBox(true)}
      </Popover.Popup>
    </Popover.Root>
  );

  const codeSettings = (
    <Popover.Root>
      <Tooltip label="Code view settings">
        <Popover.Trigger
          render={
            <Button
              variant="ghost"
              size="sm"
              xstyle={styles.edge}
              aria-label="Code view settings"
              icon={<IconSliders size={20} />}
            />
          }
        />
      </Tooltip>
      {/* The content lens stands alone. File filtering and organization come
          next; lower-frequency rendering preferences come last. Every setting
          remains one row wearing the shape of its answer, which is the
          vocabulary in `ui/setting-row`. */}
      <Popover.Popup
        side="bottom"
        align="end"
        initialFocus
        xstyle={styles.settingsPopup}
      >
        {phoneLayout && (
          <div {...stylex.props(styles.settingsPhoneRow)}>
            <div
              ref={
                diffSource === "worktree"
                  ? setWorktreeToolbarTarget
                  : setDiffControlsTarget
              }
              {...stylex.props(styles.settingsPhoneSlot)}
            />
            {handEdited.length > 0 && send && (
              <Button variant="soft" onClick={tellAgentAboutEdits}>
                Tell {AGENT_NAME} about edits
              </Button>
            )}
          </div>
        )}
        {worktreeAvailable && (
          <>
            <DiffSourceSetting
              value={diffSource}
              onValueChange={setDiffSource}
            />
            <div aria-hidden {...stylex.props(styles.rule)} />
          </>
        )}
        <SettingRow label="Code view">
          <Segmented
            label="Code view"
            size="sm"
            value={codeView}
            onValueChange={(next) => {
              if (next !== "all" && next !== "guide" && next !== "flow") return;
              if (next === "flow" && codeView !== "flow" && codeFlowError) {
                resetCodeFlowError();
              }
              setCodeView(next);
            }}
          >
            <SegmentedOption value="all">Changes</SegmentedOption>
            <SegmentedOption value="guide">Guide</SegmentedOption>
            <SegmentedOption
              value="flow"
              disabled={
                (!diff?.patch && !diff?.skippedFiles) || !prPatchVersion
              }
            >
              Flow
            </SegmentedOption>
          </Segmented>
        </SettingRow>

        <div aria-hidden {...stylex.props(styles.rule)} />

        <CodeOrganizationSettings
          settings={organizationSettings}
          reviewedFilesAvailable={!!reviewedFiles}
          defaultOrderLabel="Pull request"
        />

        <div aria-hidden {...stylex.props(styles.rule)} />

        <CodeDisplaySettings {...codeDisplaySettings} />
      </Popover.Popup>
    </Popover.Root>
  );

  const pageOptions = [
    [
      "overview",
      "Overview",
      comments.length || undefined,
      <IconChecklist key="overview" size={20} />,
    ],
    [
      "commits",
      "Commits",
      pr.commits?.length || undefined,
      <IconGitCommit key="commits" size={20} />,
    ],
    [
      "checks",
      "Checks",
      pr.checks?.length || undefined,
      <IconCheckCircle key="checks" size={20} />,
    ],
    [
      "files",
      "Files changed",
      files.length || undefined,
      <IconFile key="files" size={20} />,
    ],
  ] as const;

  // Desktop switches pages in the bar's tab row. Phone opens Files from
  // Overview.
  // Phone hides the tabs through a layout-free wrapper: the tab list owns its
  // own `display`, so a className can only add what it leaves unset.
  const pageTabs = (
    <div {...stylex.props(styles.desktopOnly)}>
      <UnderlineTabs.Root
        label="Pull request pages"
        value={page}
        onValueChange={(next) => {
          if (
            next === "overview" ||
            next === "commits" ||
            next === "checks" ||
            next === "files"
          )
            setPage(next);
        }}
        className={classString(styles.keep)}
      >
        {pageOptions.map(([key, label, count, icon]) => (
          <UnderlineTabs.Tab key={key} value={key} icon={icon} count={count}>
            {label}
          </UnderlineTabs.Tab>
        ))}
      </UnderlineTabs.Root>
    </div>
  );

  const fileControls = (
    <div
      // Keep display controls separate from the trailing, fixed page navigation.
      {...stylex.props(
        styles.fileControls,
        !compactToolbar && styles.pushEnd,
        page !== "files" && styles.invisible,
      )}
      inert={page !== "files"}
      aria-hidden={page !== "files"}
    >
      {diffSource === "worktree" ? (
        <div
          ref={setWorktreeToolbarTarget}
          {...stylex.props(styles.toolbarSlot)}
        />
      ) : (
        <>
          {handEdited.length > 0 && send && (
            <Button
              variant="default"
              size="sm"
              onClick={tellAgentAboutEdits}
              title="Sends a note listing your hand-edits so they get committed and pushed"
            >
              Tell {AGENT_NAME} about {handEdited.length} edit
              {handEdited.length === 1 ? "" : "s"}
            </Button>
          )}
          <div
            ref={setDiffControlsTarget}
            {...stylex.props(styles.fileControls)}
          />
          {codeSettings}
        </>
      )}
    </div>
  );

  const prActions = (
    <Menu.Root>
      <Tooltip label="Pull request actions">
        <Menu.Trigger
          render={
            <Button
              variant="ghost"
              xstyle={styles.edge}
              aria-label="Pull request actions"
              icon={<IconDotsHorizontal size={20} />}
            />
          }
        />
      </Tooltip>
      <Menu.Popup align="end">
        {phoneLayout && page === "files" && (
          <Menu.Item onClick={() => setPage("overview")}>Overview</Menu.Item>
        )}
        {phoneLayout && (targets.length > 1 || linkable) && (
          <div {...stylex.props(styles.menuPicker)}>{targetPicker}</div>
        )}

        {onOpenSession && (
          <Menu.Item onClick={onOpenSession}>
            <IconBranches size={20} className={MENU_ICON} />
            {openSessionLabel}
          </Menu.Item>
        )}
        {onStartSession &&
          sessionActionTarget === undefined &&
          headerCompact && (
            <Menu.Item onClick={onStartSession}>
              <IconPlus size={20} className={MENU_ICON} />
              <MenuLabel>{sessionActionLabel}</MenuLabel>
            </Menu.Item>
          )}
        <Menu.Item render={<a href={pr.url} target="_blank" rel="noopener" />}>
          <BrandMark name={provider.key} size={16} className={MENU_ICON} />
          <MenuLabel>Open on {provider.name}</MenuLabel>
        </Menu.Item>
        {pr.staging?.url && (
          <Menu.Item
            render={<a href={pr.staging.url} target="_blank" rel="noopener" />}
          >
            <IconGlobe size={20} className={MENU_ICON} />
            <MenuLabel>
              {pr.staging.production ? "Open in production" : "Open preview"}
            </MenuLabel>
          </Menu.Item>
        )}
        <Menu.Item
          onClick={() =>
            copyPrLink(pr.url, { toast: "Pull request link copied" })
          }
        >
          <IconCopy size={20} className={MENU_ICON} />
          <MenuLabel>Copy PR link</MenuLabel>
        </Menu.Item>
        {pr.state === "OPEN" && (
          <>
            <Menu.Separator />
            {pr.isDraft && (
              <Menu.Item onClick={handleMarkReady} disabled={markingReady}>
                <IconCheck size={20} className={MENU_ICON} />
                {markingReady ? "Marking ready…" : "Ready for review"}
              </Menu.Item>
            )}
            {(choices.all.includes("merge") || mergeScheduled) && (
              <Menu.Item onClick={handleMerge} disabled={merging}>
                {mergeScheduled ? (
                  <IconUndo size={20} className={MENU_ICON} />
                ) : (
                  <IconGitMerge size={20} className={MENU_ICON} />
                )}
                {merging
                  ? "Merging…"
                  : mergeScheduled
                    ? "Undo"
                    : "Squash and merge"}
              </Menu.Item>
            )}
            {!mergeScheduled && choices.all.includes("auto") && (
              <Menu.Item
                onClick={() => chooseMerge("auto")}
                disabled={autoMergeBusy || merging}
              >
                <IconClock size={20} className={MENU_ICON} />
                {MERGE_CHOICE_LABEL.auto}
              </Menu.Item>
            )}
            {choices.all.includes("cancel-auto") && (
              <Menu.Item
                onClick={() => chooseMerge("cancel-auto")}
                disabled={autoMergeBusy}
              >
                <IconX size={20} className={MENU_ICON} />
                {MERGE_CHOICE_LABEL["cancel-auto"]}
              </Menu.Item>
            )}
            {!mergeScheduled && choices.all.includes("force") && (
              <Menu.Item
                tone="danger"
                onClick={() => chooseMerge("force")}
                disabled={merging}
              >
                <IconWarningTriangle size={20} {...stylex.props(styles.red)} />
                {MERGE_CHOICE_LABEL.force}
              </Menu.Item>
            )}
            <Menu.Item
              tone="danger"
              onClick={handleClose}
              closeOnClick={confirmClose}
              disabled={closing}
            >
              <IconX size={20} className={MENU_ICON} />
              {closing
                ? "Closing…"
                : confirmClose
                  ? "Confirm close pull request"
                  : "Close pull request"}
            </Menu.Item>
          </>
        )}
      </Menu.Popup>
    </Menu.Root>
  );

  // The bar's trailing controls: stack, preview, merge status, review.
  const barActions = (
    <>
      {/* A stack is secondary navigation, not page content. Keep its
              compact position/size chip in the bar and reveal the full rail
              in the shared popover instead of spending canvas height. */}
      {caps.stacks && pr.stack && (
        <PrStackChip
          pr={pr}
          tone={statusMark.tone}
          headline={statusMark.label}
          repo={active?.repo}
          onOpenPr={onOpenPr}
        />
      )}
      {pr.staging?.url && !headerCompact && (
        <Tooltip label={stagingLabel(pr.staging)}>
          <Button
            variant="ghost"
            icon={<IconGlobe size={20} />}
            xstyle={styles.keep}
            render={<a href={pr.staging.url} target="_blank" rel="noopener" />}
            aria-label={stagingLabel(pr.staging)}
          />
        </Tooltip>
      )}
      {mergeStatus}
      {canCommentOnReview(pr.state, caps.reviewComments) && (
        <Button
          variant="primary"
          xstyle={styles.keep}
          onClick={() => setReviewOpen(true)}
        >
          Finish review
          {pending.length > 0 ? ` (${pending.length})` : ""}
        </Button>
      )}
      {sessionActionTarget === undefined &&
        !headerCompact &&
        sessionActionButton}
      {prActions}
    </>
  );

  return (
    <div
      {...sx(
        [styles.canvas, compactToolbar ? styles.canvasScroll : styles.clip],
        SELECTABLE,
      )}
      data-review-canvas="true"
      ref={setRoot}
    >
      {sessionActionTarget && sessionActionButton
        ? createPortal(sessionActionButton, sessionActionTarget)
        : null}
      {/* Phone dedicates one row to the current page; secondary controls stay in menus. */}
      <ReviewToolbar compact={compactToolbar}>
        {phoneLayout ? (
          <PhoneReviewHeader
            // The overview names the PR by number; its own first lines
            // carry the full title.
            title={
              page === "files"
                ? diffSource === "worktree"
                  ? "Worktree changes"
                  : "Files changed"
                : `#${pr.number}`
            }
            subtitle={
              page === "files" && diffSource === "pull-request" ? (
                <DiffStat files={files} />
              ) : active?.repo ? (
                repoLabel(active.repo)
              ) : (
                provider.name
              )
            }
            navigation={
              page === "files" ? (
                <PhoneTopBarAction
                  aria-label="Back to overview"
                  onClick={() => setPage("overview")}
                  icon={<IconChevronLeft size={22} />}
                />
              ) : (
                phoneNavigation
              )
            }
            actions={
              <>
                {page === "files" && codeSettings}
                {prActions}
              </>
            }
          />
        ) : (
          // Review is one edge-to-edge top bar in GitHub's shape: the title
          // large, the facts under it, then the pages.
          <header {...stylex.props(styles.header)}>
            <div {...stylex.props(styles.headerRow)}>
              {targetPicker}
              <h1 {...stylex.props(styles.headerTitle)}>
                {pr.title}{" "}
                <a
                  {...stylex.props(styles.numberLink)}
                  href={pr.url}
                  target="_blank"
                  rel="noopener"
                >
                  #{pr.number}
                </a>
              </h1>
              {/* The 32px actions centre on the title's first line (its
                  line box is ~25px) without making the row taller. */}
              <div {...stylex.props(styles.headerActions)}>{barActions}</div>
            </div>
            <div {...stylex.props(styles.identity)}>
              <PrIdentityLine
                pr={pr}
                provider={provider}
                statusMark={statusMark}
                showSize={false}
              />
            </div>
            <div {...stylex.props(styles.tabRow, styles.headerTabs)}>
              {pageTabs}
              {page !== "files" ? (
                <span {...stylex.props(styles.headerStat)}>
                  <DiffStat
                    files={files}
                    additions={pr.additions}
                    deletions={pr.deletions}
                  />
                </span>
              ) : (
                fileControls
              )}
            </div>
          </header>
        )}
      </ReviewToolbar>

      {caps.stacks && !pr.stack && (
        <StackLinkSection pr={pr} sessionId={sessionId} onLinked={load} />
      )}

      {page === "commits" ? (
        <PrCommitsPage
          pr={pr}
          provider={provider}
          commitNotes={caps.commitNotes}
        />
      ) : page === "checks" ? (
        <PrChecksPage
          summary={checkSummary}
          onFixChecks={
            send && checkSummary.failed > 0
              ? () => handleFixChecks(summaryDraft)
              : undefined
          }
        />
      ) : page === "overview" ? (
        <PrOverviewPage
          compactToolbar={compactToolbar}
          sessionId={sessionId}
          provider={provider}
          pr={pr}
          send={send}
          railStacked={railStacked}
          rail={rail}
          mergeBox={mergeBox}
          statusMark={statusMark}
          hideWideOverviewRail={hideWideOverviewRail}
          walkthrough={walkthrough}
          bodyHtml={bodyHtml}
          comments={comments}
          markdownRepo={markdownRepo}
          onAddToInput={onAddToInput}
        />
      ) : (
        <PrFilesPage
          diffSource={diffSource}
          fileListMode={fileListMode}
          files={files}
          reviewedFiles={reviewedFiles}
          changedFiles={changedFiles}
          onSetReviewed={reviewedFiles ? setReviewed : undefined}
          reviewGroups={reviewGroups}
          groupsFromGuide={groupsFromGuide}
          removedFiles={
            removedFiles?.target === loadTargetKey
              ? removedFiles.removed
              : undefined
          }
          resolvedThreadCount={loadedThreads?.length ?? 0}
          showReviewThreads={showReviewThreads}
          onShowReviewThreadsChange={setShowReviewThreads}
          pendingCount={pending.length}
          onFinishReview={() => setReviewOpen(true)}
          mergeAction={phoneMergeAction}
          reviewProvider={
            canCommentOnReview(pr.state, caps.reviewComments)
              ? provider.name
              : undefined
          }
          reviewFiles={orderedReviewFiles}
          showFileStats={showFileStats}
          onOpenFile={scrollToFile}
          sessionId={sessionId}
          sessionRunning={sessionRunning}
          canSend={!!send && !!editGate}
          send={send ?? NOOP_SEND}
          activeRepoId={activeRepoId}
          worktreeToolbarTarget={worktreeToolbarTarget}
          onDiffSourceChange={setDiffSource}
          codeView={codeView}
          codeFlowData={codeFlow?.key === codeFlowKey ? codeFlow.data : null}
          codeFlowLoading={
            codeFlowLoading || (codeFlow?.key !== codeFlowKey && !codeFlowError)
          }
          codeFlowError={codeFlowError}
          onRetryCodeFlow={() => void refreshCodeFlow()}
          diff={diff}
          diffOptions={diffOptions}
          diffError={diffError}
          diffLoading={diffLoading}
          diffOutOfDate={diffOutOfDate}
          onRetryDiff={retryDiff}
          guideLoading={guideLoading}
          currentGuide={currentGuide}
          guideFailed={guideFailed}
          onRetryGuide={() => void loadGuide()}
          guideSections={guideSections}
          groupDiff={grouping === "ai" && diffLoadPolicy.groupFiles}
        />
      )}

      {phoneLayout && page === "overview" && (
        <div aria-label="Review actions" {...stylex.props(styles.phoneActions)}>
          {/* Merge and Ready for review live in the overview's status card. */}
          <Button
            variant="soft"
            xstyle={styles.grow1}
            onClick={() => setPage("files")}
          >
            View {files.length} files
          </Button>
          {canCommentOnReview(pr.state, caps.reviewComments) && (
            <Button
              variant="primary"
              xstyle={styles.grow1}
              onClick={() => setReviewOpen(true)}
            >
              Finish review{pending.length ? ` (${pending.length})` : ""}
            </Button>
          )}
        </div>
      )}

      {closeError && (
        <p role="alert" {...sx(styles.alertLine, SELECTABLE)}>
          {closeError}
        </p>
      )}
      {mergeError && !reviewOpen && (
        <p role="alert" {...sx(styles.alertLine, SELECTABLE)}>
          {mergeError}
        </p>
      )}

      {mergeConfirmation}
      {reviewOpen && (
        <FinishReviewDialog
          prNumber={pr.number}
          pendingCount={pending.length}
          event={reviewEvent}
          canGiveVerdict={canGiveVerdict}
          onEventChange={setReviewEvent}
          defaultSummary={summaryDraft}
          canMerge={canMergeAfterReview}
          onFixChecks={
            checkSummary.failed > 0 && send ? handleFixChecks : undefined
          }
          mergeAfterReview={mergeAfterReview}
          onMergeAfterReviewChange={setMergeAfterReview}
          error={reviewError || mergeError}
          submitting={submitting}
          submitLabel={reviewSubmitLabel}
          onSubmit={handleSubmitReview}
          onClose={(summary) => {
            setSummaryDraft(summary);
            setReviewOpen(false);
          }}
        />
      )}
    </div>
  );
}

const truncate = {
  overflow: "hidden",
  textOverflow: "ellipsis",
  whiteSpace: "nowrap",
} as const;

const styles = stylex.create({
  /** The review target's trigger gives way before the toolbar around it. */
  fit: { minWidth: 0 },
  keep: { flexShrink: 0 },
  noFlex: { flex: "none" },
  grow: { minWidth: 0, flex: 1 },
  grow1: { flex: 1 },
  inlineFlex: { display: "inline-flex" },
  invisible: { visibility: "hidden" },
  pushEnd: { marginLeft: "auto" },
  pretty: { textWrap: "pretty" },
  faint: { color: color.faint },
  dim: { color: color.dim },
  fg: { color: color.fg },
  red: { color: color.red },

  // The review target picker.
  targetLabel: {
    ...truncate,
    maxWidth: {
      default: prScale.targetLabelMax,
      [media.phone]: prScale.targetLabelMaxPhone,
    },
  },
  targetPopup: { width: prScale.targetPopupWidth, padding: space.s6 },
  targetHeading: {
    paddingInline: space.s8,
    paddingBlock: space.s6,
    fontSize: text.meta,
    fontWeight: weight.medium,
    color: color.faint,
  },
  targetList: { display: "flex", flexDirection: "column", gap: space.s2 },
  /** ListRow's plain row, centred, 40px and with an 8px gap. */
  targetRow: {
    display: "flex",
    width: "100%",
    minWidth: 0,
    minHeight: space.s40,
    alignItems: "center",
    gap: space.s8,
    textAlign: "left",
    borderRadius: radius.md,
    ["cornerShape"]: corner.squircle,
    paddingInline: space.s8,
    paddingBlock: space.s6,
    backgroundColor: {
      default: null,
      ":hover": { default: null, [media.hover]: color.hover },
      ":is([aria-current])": color.selected,
    },
    color: { default: null, ":is([aria-current])": color.fg },
    transitionProperty: "color, background-color",
    transitionDuration: motion.micro,
    transitionTimingFunction: motion.ease,
  },
  /** The PR state glyph in the stroke icons' 20px box, so names align. */
  targetGlyph: {
    display: "flex",
    flexShrink: 0,
    alignItems: "center",
    justifyContent: "center",
    width: space.s20,
    height: space.s20,
  },
  targetName: {
    ...truncate,
    display: "block",
    fontSize: text.label,
    fontWeight: weight.medium,
    color: color.fg,
  },
  targetDetail: {
    ...truncate,
    display: "block",
    fontSize: text.meta,
    fontWeight: weight.regular,
    color: color.faint,
  },
  targetLink: {
    marginTop: space.s6,
    borderTopStyle: "solid",
    borderTopWidth: stroke.hairline,
    borderTopColor: color.dividerSoft,
    paddingInline: space.s4,
    paddingTop: space.s6,
  },
  menuPicker: { paddingInline: space.s8, paddingBlock: space.s4 },

  // Loading and failure, before there is a PR to show.
  stateColumn: {
    display: "flex",
    minHeight: 0,
    flex: 1,
    flexDirection: "column",
  },
  phoneNav: {
    display: "flex",
    minHeight: prScale.phoneNavHeight,
    alignItems: "center",
    paddingInline: space.s12,
  },
  /** Clears the standing summary card on desktop. */
  canvasClearance: {
    marginRight: { default: null, [media.desktop]: prScale.canvasClearance },
  },
  /** The loader sits a little above centre, where the eye expects it. */
  loadingLift: { translate: prScale.loadingLift },
  loadingText: {
    fontSize: text.label,
    fontWeight: weight.medium,
    color: color.fg,
  },
  alertLine: {
    paddingInline: space.s16,
    fontSize: text.label,
    fontWeight: weight.regular,
    color: color.red,
  },

  // The canvas.
  canvas: {
    position: "relative",
    display: "flex",
    height: "100%",
    minHeight: 0,
    flexDirection: "column",
    backgroundColor: color.page,
  },
  canvasScroll: { overflowX: "hidden", overflowY: "auto" },
  clip: { overflow: "hidden" },
  /** The toolbar row when a branch has no pull request yet. Desktop gets its
   *  edge from the shared floating toolbar; phone keeps the divider of its
   *  edge-to-edge review chrome. Nothing in it shrinks: it scrolls. */
  noPrBar: {
    display: { default: "flex", "::-webkit-scrollbar": "none" },
    flexShrink: { default: 0, ":is(*) > *": 0 },
    alignItems: "center",
    gap: space.s8,
    overflowX: "auto",
    paddingInline: space.s12,
    paddingBlock: space.s8,
    whiteSpace: "nowrap",
    scrollbarWidth: "none",
    borderBottomStyle: { default: null, [media.phone]: "solid" },
    borderBottomWidth: { default: null, [media.phone]: stroke.hairline },
    borderBottomColor: { default: null, [media.phone]: color.divider },
  },
  /** Where the diff panel portals its own controls. */
  toolbarSlot: {
    display: "flex",
    flexShrink: 0,
    alignItems: "center",
    gap: space.s10,
    fontSize: text.label,
  },
  main: { minHeight: 0, flex: 1, backgroundColor: color.page },
  mainVisible: { overflowY: "visible" },
  mainScroll: { overflowY: "auto" },
  walkthrough: {
    marginInline: "auto",
    width: "100%",
    maxWidth: geometry.pageNarrow,
    paddingInline: { default: space.s20, [media.small]: space.s16 },
    paddingTop: space.s16,
  },
  worktreeDiff: {
    maxWidth: prScale.worktreeDiffMax,
    paddingInline: { default: space.s8, [media.phone]: space.s4 },
    paddingBottom: space.s8,
  },
  worktreeDiffCompact: {
    width: { default: "auto", [media.phone]: "100%" },
    paddingTop: 0,
  },
  worktreeDiffCentred: {
    marginInline: "auto",
    width: "100%",
    paddingTop: space.s8,
  },
  gitColumn: {
    marginInline: "auto",
    display: "flex",
    width: "100%",
    maxWidth: geometry.pageNarrow,
    flexDirection: "column",
    gap: space.s16,
    paddingBlock: space.s16,
    paddingInline: { default: space.s20, [media.small]: space.s16 },
  },

  // The PR toolbar.
  railBeside: { width: prScale.railWidth, flexShrink: 0 },
  mergePopup: {
    maxWidth: prScale.popupViewportMax,
    overflow: "hidden",
    padding: 0,
  },
  settingsPopup: {
    display: "flex",
    width: prScale.settingsPopupWidth,
    maxWidth: prScale.popupViewportMax,
    maxHeight: prScale.settingsPopupMax,
    overflowY: "auto",
    flexDirection: "column",
    gap: space.s2,
    padding: space.s12,
  },
  settingsPhoneRow: {
    display: "flex",
    flexWrap: "wrap",
    alignItems: "center",
    gap: space.s8,
    paddingBottom: space.s8,
  },
  settingsPhoneSlot: { display: "flex", alignItems: "center", gap: space.s8 },
  rule: {
    marginInline: space.s8,
    marginBlock: space.s6,
    height: geometry.hairline,
    backgroundColor: color.line,
  },
  desktopOnly: { display: { default: "contents", [media.phone]: "none" } },
  fileControls: {
    display: "flex",
    flexShrink: 0,
    alignItems: "center",
    gap: { default: space.s6, [media.phone]: space.s8 },
  },
  numberLink: {
    fontWeight: weight.regular,
    textDecorationLine: "none",
    color: {
      default: color.faint,
      ":hover": { default: color.faint, [media.hover]: color.link },
    },
  },
  // The new layout's edge-to-edge top bar.
  header: {
    flexShrink: 0,
    backgroundColor: color.page,
    paddingInline: space.s24,
    paddingTop: space.s16,
  },
  headerRow: {
    display: "flex",
    minWidth: 0,
    alignItems: "flex-start",
    gap: space.s12,
  },
  headerTitle: {
    margin: 0,
    minWidth: 0,
    flex: 1,
    overflowWrap: "break-word",
    fontSize: text.sectionTitle,
    fontWeight: weight.strong,
    lineHeight: leading.tight,
    color: color.fg,
  },
  /** The 32px actions centre on the title's first line without making the
   *  row taller. */
  headerActions: {
    marginBlock: `calc(-1 * ${space.s4})`,
    display: "flex",
    flexShrink: 0,
    alignItems: "center",
    gap: space.s8,
  },
  identity: { marginTop: space.s10 },
  tabRow: {
    display: "flex",
    height: space.s40,
    alignItems: "stretch",
    gap: space.s8,
    paddingInline: space.s16,
  },
  headerTabs: {
    marginInline: `calc(-1 * ${space.s24})`,
    marginTop: space.s12,
    borderBottomStyle: "solid",
    borderBottomWidth: stroke.hairline,
    borderBottomColor: color.divider,
  },
  headerStat: {
    marginLeft: "auto",
    display: "flex",
    alignItems: "center",
    paddingRight: space.s8,
  },
  /** The phone overview's footer of review actions, clear of the home bar. */
  phoneActions: {
    display: "flex",
    flexShrink: 0,
    alignItems: "center",
    gap: space.s8,
    backgroundColor: color.page,
    paddingInline: space.s12,
    paddingTop: space.s8,
    paddingBottom: prScale.safeBottomPad,
  },
  /** An icon button at the toolbar's end hangs its plate past the edge so
   *  the glyph, not the plate, lines up with the content below. */
  edge: {
    marginInlineEnd: {
      default: null,
      [media.desktop]: `calc(-1 * ${space.s6})`,
    },
  },
});
