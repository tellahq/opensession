import { repoLabel } from "../lib/repo-label";
import React, { useEffect, useEffectEvent, useState, useRef } from "react";
import { preloadDiffHighlighter } from "../lib/diff-highlighter";
import * as stylex from "@stylexjs/stylex";
import type { StyleXStyles } from "@stylexjs/stylex";
import { createPortal } from "react-dom";
import type {
  CodeFlowResult,
  DiffFileGroup,
  DirectShip,
  RepoDiff,
  WSClientMessage,
} from "../lib/types";
import { useSessionDiffResource } from "../hooks/useApiResources";
import {
  API_BASE,
  fetchDiffGroups,
  fetchCodeFlow,
  discardDiffFile,
  fetchWorktreeFile,
  saveWorktreeFile,
} from "../lib/api";
import { CommentableDiff, PrFileTree } from "./DeferredDiff";
import type { CommentTarget } from "../lib/commentable-diff";
import { getCurrentUser } from "./UserPicker";
import { Segmented, SegmentedOption } from "../ui/segmented";
import { SettingRow } from "../ui/setting-row";
import { Tooltip } from "../ui/tooltip";
import { Button } from "../ui/button";
import { Spinner } from "../ui/spinner";
import { AGENT_NAME } from "../lib/brand";
import { EmptyState, InlineAlert, ListSkeleton } from "../ui/state";
import { Badge } from "../ui/badge";
import { UnderlineTabs } from "../ui/tabs";
import { CodeFlow } from "./CodeFlow";
import { DiffStat } from "./DiffStat";
import { fullTime } from "../lib/time";
import { revealDiffFile } from "../lib/diff-navigation";
import { ruleGroups } from "../lib/review-groups";
import { useLocalReviewedFiles } from "../hooks/useLocalReviewedFiles";
import { IconBranches, IconRestore, IconRocket, IconSliders } from "./icons";
import { Popover } from "../ui/popover";
import {
  CodeDisplaySettings,
  CodeOrganizationSettings,
  DiffSourceSetting,
} from "./CodeDisplaySettings";
import {
  useCodeDisplaySettings,
  useCodeOrganizationSettings,
} from "../hooks/useCodeDisplaySettings";
import { errorMessage } from "../lib/error-message";
import { useLatestDirectShip } from "./ShipActions";
import { diffPanelOffset, reviewSize } from "../lib/review.stylex";
import {
  color,
  controlHeight,
  font,
  layer,
  media,
  space,
  stroke,
  text,
} from "../ui/tokens.stylex";

interface Props {
  sessionId: string;
  isRunning: boolean;
  canSend: boolean;
  send: (msg: WSClientMessage) => void;
  /** Shared diff state (lifted so the Changes tab badge and this panel poll
   *  once, not twice). When omitted, the panel fetches on its own. */
  diff?: SessionDiffState;
  /** Start on this repository when Review switches from its PR diff. */
  repo?: string;
  /** Move the diff summary and view controls into a parent review toolbar. */
  toolbarTarget?: HTMLDivElement | null;
  /** The full review canvas has room for file navigation; side panels do not. */
  showFileList?: boolean;
  /** Shown when Review can switch between its PR and live worktree diffs. */
  source?: "pull-request" | "worktree";
  onSourceChange?: (source: "pull-request" | "worktree") => void;
  /** Bumped when the session's git state changes (pushes, PR events). */
  gitRefreshTick?: number;
  /** Open the shipped-change Slack composer for a direct ship. */
  onShareShipped?: () => void;
}

export interface SessionDiffState {
  repos: RepoDiff[] | null;
  loading: boolean;
  error: string | null;
  reload: () => Promise<void>;
}

/**
 * Whether two poll results would render the same file list. The server stamps
 * each repo's patch with a content hash, so the version pair settles it; the
 * empty-diff placeholder carries no hash, which is what the size guards cover.
 */
function sameRepoDiffs(a: RepoDiff[] | null, b: RepoDiff[]): boolean {
  if (a === null || a.length !== b.length) return false;
  return a.every((repo, i) => {
    const next = b[i];
    return (
      repo.repo === next.repo &&
      repo.diff.diffVersion === next.diff.diffVersion &&
      repo.diff.rawPatch.length === next.diff.rawPatch.length &&
      repo.diff.files.length === next.diff.files.length
    );
  });
}

/**
 * Fetch + poll a session's live worktree diff. Used both by the DiffPanel and
 * by SessionViewer (to show the changed-file count on the Changes tab) — sharing
 * one hook means one poll instead of two racing fetches of the same big patch.
 * `enabled: false` parks it (no fetch) so callers can gate on panel visibility.
 */
export function useSessionDiff(
  sessionId: string,
  opts: { enabled?: boolean; isRunning: boolean },
): SessionDiffState {
  const { enabled = true, isRunning } = opts;
  const {
    data,
    error: requestError,
    isLoading,
    mutate,
  } = useSessionDiffResource(sessionId, {
    enabled,
    refreshInterval: enabled ? (isRunning ? 8000 : 30000) : 0,
    // The same patch comes back on most polls. Suppress that update before it
    // reaches React, because rendering a large diff parses every file again.
    compare: (previous, next) => {
      if (previous === next) return true;
      if (!previous || !next) return false;
      return sameRepoDiffs(previous.repos || [], next.repos || []);
    },
  });
  const repos = data?.repos ?? null;
  const loading = isLoading && !data;
  // A failed background revalidation must not replace a usable stale patch.
  const error = data
    ? null
    : requestError instanceof Error
      ? requestError.message
      : requestError
        ? "Failed to load diff."
        : null;
  const reload = async () => {
    await mutate();
  };

  return { repos, loading, error, reload };
}

export function DiffPanel({
  sessionId,
  isRunning,
  canSend,
  send,
  diff,
  repo,
  toolbarTarget,
  showFileList = true,
  source,
  onSourceChange,
  gitRefreshTick,
  onShareShipped,
}: Props) {
  // Fetch the diff highlighter while the patch is still on its way
  // (lib/diff-highlighter.ts).
  useEffect(() => {
    void preloadDiffHighlighter();
  }, []);
  const [active, setActive] = useState(0);
  const [view, setView] = useState<"files" | "flow">("files");
  // Sidebar Changes is another code viewer, not a reduced diff. It reads and
  // writes the same rendering preferences as Review, with a narrow-safe
  // unified fallback until the person picks a layout.
  const codeDisplaySettings = useCodeDisplaySettings("unified");
  const organizationSettings = useCodeOrganizationSettings();
  const { grouping, fileListMode, fileOrder, sortDirection, hideReviewed } =
    organizationSettings;
  const [groups, setGroups] = useState<{
    repo: string;
    patch: string;
    groups: DiffFileGroup[] | null;
  } | null>(null);
  const [groupsLoading, setGroupsLoading] = useState(false);
  const [groupsRetry, setGroupsRetry] = useState(0);
  // Use the caller's shared diff state when given; otherwise self-poll.
  const self = useSessionDiff(sessionId, { enabled: !diff, isRunning });
  const { repos, loading, error, reload } = diff ?? self;

  const changed = (repos || []).filter(
    (repo) => repo.diff.rawPatch?.trim() || repo.diff.files.length > 0,
  );
  // Content key: re-run only when the repo list's ordering changes, while the
  // sync reads the live `changed` through an effect event.
  const changedReposKey = (changed || [])
    .map((candidate) => candidate.repo)
    .join("\0");
  const syncActiveRepo = useEffectEvent(() => {
    if (!repo) return;
    const index = changed.findIndex((candidate) => candidate.repo === repo);
    if (index >= 0)
      setActive((current) => (current === index ? current : index));
  });
  useEffect(() => {
    syncActiveRepo();
  }, [repo, changedReposKey]);
  const cur =
    changed[Math.min(active, changed.length - 1)] || changed[0] || null;
  const groupPatch = cur?.diff.rawPatch || "";
  const groupFileCount = cur?.diff.files.length || 0;
  // A worktree has no provider-side "Viewed" state, so review marks live in
  // this browser, keyed by each file's diff: an agent edit to a reviewed file
  // shows it as changed since review.
  const localReview = useLocalReviewedFiles(
    cur ? `worktree:${sessionId}:${cur.repo}` : null,
    groupPatch,
  );
  const patchVersion = cur?.diff.diffVersion || "";
  const flowRepo = cur?.repo;
  const flowKey = cur ? `${sessionId}\0${flowRepo}\0${patchVersion}` : "";
  const [flow, setFlow] = useState<{
    key: string;
    data: CodeFlowResult;
  } | null>(null);
  const [flowLoading, setFlowLoading] = useState(false);
  const [flowError, setFlowError] = useState<string | null>(null);
  const flowGeneration = useRef(0);
  const panelRef = useRef<HTMLDivElement | null>(null);
  const [diffControlsTarget, setDiffControlsTarget] =
    useState<HTMLDivElement | null>(null);

  // Keyed on the semantic inputs (session/repo/diff version), not the
  // per-poll `cur` object, so the flow effect doesn't re-arm every poll.
  const loadFlow = useEffectEvent(async () => {
    if (!flowRepo || !flowKey) return;
    const generation = ++flowGeneration.current;
    setFlowLoading(true);
    setFlowError(null);
    await (async () => {
      const data = await fetchCodeFlow(sessionId, flowRepo);
      if (!data)
        throw new Error("Code flow isn't available for these changes.");
      if (data.diffVersion !== patchVersion) {
        if (generation === flowGeneration.current) {
          setFlowError(
            "Changes updated while code flow was loading. Try again.",
          );
        }
        return;
      }
      if (generation === flowGeneration.current)
        setFlow({ key: flowKey, data });
    })()
      .catch(async (error) => {
        if (generation === flowGeneration.current)
          setFlowError(errorMessage(error, "Couldn't load code flow."));
      })
      .finally(async () => {
        if (generation === flowGeneration.current) setFlowLoading(false);
      });
  });

  const refreshFlow = async () => {
    flowGeneration.current += 1;
    setFlow(null);
    setFlowError(null);
    setFlowLoading(true);
    await reload();
    setFlowLoading(false);
  };

  useEffect(() => {
    if (view !== "flow" || flowLoading || flowError) return;
    if (flow && flow.key !== flowKey) {
      setFlowError(
        "Changes updated. Refresh code flow to analyze the latest diff.",
      );
      return;
    }
    if (!flow) void loadFlow();
  }, [view, flowKey, flow, flowLoading, flowError]);

  useEffect(() => {
    setFlow(null);
    setFlowLoading(false);
    setFlowError(null);
    flowGeneration.current += 1;
  }, [sessionId, cur?.repo]);

  useEffect(() => setView("files"), [sessionId]);

  function openFlowLocation(path: string) {
    setView("files");
    requestAnimationFrame(() =>
      requestAnimationFrame(() => revealDiffFile(panelRef.current, path)),
    );
  }

  const loadGroups = useEffectEvent(() => {
    if (grouping !== "ai" || !cur || !groupPatch || groupFileCount < 3) {
      setGroups(null);
      setGroupsLoading(false);
      return;
    }
    let live = true;
    let retryTimer: ReturnType<typeof setTimeout> | undefined;
    setGroups(null);
    setGroupsLoading(true);
    const retryLater = () => {
      retryTimer = setTimeout(
        () => setGroupsRetry((attempt) => attempt + 1),
        125_000,
      );
    };
    fetchDiffGroups(sessionId, cur.repo, cur.diff.files, groupPatch)
      .then((result) => {
        if (!live) return;
        setGroups({ repo: cur.repo, patch: groupPatch, groups: result.groups });
        if (!result.groups) retryLater();
      })
      .catch(() => {
        if (!live) return;
        setGroups({ repo: cur.repo, patch: groupPatch, groups: null });
        retryLater();
      })
      .finally(() => {
        if (live) setGroupsLoading(false);
      });
    return () => {
      live = false;
      if (retryTimer) clearTimeout(retryTimer);
    };
  });
  useEffect(() => {
    loadGroups();
  }, [sessionId, cur?.repo, groupPatch, groupFileCount, groupsRetry, grouping]);

  async function handleDiscard(repo: string, path: string, oldPath?: string) {
    await discardDiffFile(sessionId, path, repo, oldPath);
    // Reflect the reverted file immediately (don't wait for the poll).
    await reload();
  }

  // Files the human edited in place (Changes-tab edit mode). Saves only touch
  // the worktree — nothing is committed — so we offer a one-click note that
  // tells the agent about the hand-edits (it reviews them and folds them into
  // its next commit). Cleared per session and once sent.
  const [handEdited, setHandEdited] = useState<
    { repo: string; path: string }[]
  >([]);
  useEffect(() => setHandEdited([]), [sessionId]);
  const recordHandEdit = (repo: string, path: string) =>
    setHandEdited((prev) =>
      prev.some((e) => e.repo === repo && e.path === path)
        ? prev
        : [...prev, { repo, path }],
    );
  function tellAgentAboutEdits() {
    if (!canSend || !handEdited.length) return;
    const list = handEdited
      .map((e) => `- \`${e.path}\` (${e.repo} repo)`)
      .join("\n");
    send({
      type: "prompt",
      sessionId,
      user: getCurrentUser(),
      content:
        `${getCurrentUser()} hand-edited these files directly in the worktree via the Changes tab editor:\n\n${list}\n\n` +
        `Review the edits, keep them (don't revert them unless they're clearly broken), and include them in your next commit on this branch.`,
    });
    setHandEdited([]);
  }

  async function handleComment(
    repo: string,
    target: CommentTarget,
    text: string,
  ) {
    if (!canSend)
      throw new Error(
        `${AGENT_NAME} is busy. Wait for the current run to finish.`,
      );
    const lines =
      target.startLine === target.endLine
        ? `line ${target.startLine}`
        : `lines ${target.startLine}–${target.endLine}`;
    send({
      type: "prompt",
      sessionId,
      user: getCurrentUser(),
      content:
        `Diff feedback from ${getCurrentUser()} on \`${target.path}\` (${lines}` +
        `${target.side === "deletions" ? ", removed lines" : ""}) in the **${repo}** repo's current diff:\n\n` +
        `${text}\n\n` +
        `Please address this in the ${repo} worktree on the current branch.`,
    });
  }

  const codeSettings = (
    <Popover.Root>
      <Tooltip label="Code view settings">
        <Popover.Trigger
          render={
            <Button
              variant="ghost"
              size="sm"
              aria-label="Code view settings"
              icon={<IconSliders size={20} />}
            />
          }
        />
      </Tooltip>
      <Popover.Popup
        side="bottom"
        align="end"
        initialFocus
        className={stylex.props(styles.settings).className}
      >
        {source && onSourceChange && (
          <>
            <DiffSourceSetting value={source} onValueChange={onSourceChange} />
            <div aria-hidden {...stylex.props(styles.rule)} />
          </>
        )}
        <SettingRow label="Code view">
          <Segmented
            size="sm"
            label="Code view"
            value={view}
            onValueChange={(next) => {
              if (next === "flow") {
                if (view !== "flow" && flowError) {
                  setFlow(null);
                  setFlowError(null);
                }
                setView("flow");
                return;
              }
              setView("files");
            }}
          >
            <SegmentedOption value="files">Changes</SegmentedOption>
            <SegmentedOption value="guide" disabled>
              Guide
            </SegmentedOption>
            <SegmentedOption value="flow" disabled={!patchVersion}>
              Flow
            </SegmentedOption>
          </Segmented>
        </SettingRow>

        <div aria-hidden {...stylex.props(styles.rule)} />

        <CodeOrganizationSettings
          settings={organizationSettings}
          reviewedFilesAvailable
          defaultOrderLabel="Worktree"
          showFileListSetting={showFileList}
        />

        <div aria-hidden {...stylex.props(styles.rule)} />

        <CodeDisplaySettings {...codeDisplaySettings} />
      </Popover.Popup>
    </Popover.Root>
  );
  // Ship surfaces refetch when the diff or the session's git state moves:
  // a push to the default branch empties the diff and records the ship.
  const shipRevision = `${gitRefreshTick ?? 0}\0${changedReposKey}\0${patchVersion}`;
  const ship = useLatestDirectShip(sessionId, shipRevision);
  const emptyState = (
    <DiffEmptyState
      isRunning={isRunning}
      ship={ship}
      onShare={onShareShipped}
    />
  );

  // The changes list's own wait (CommentableDiff), so the rows land in place.
  if (loading)
    return <ListSkeleton variant="rows" rows={4} label="Loading changes" />;
  if (error) return <InlineAlert xstyle={styles.alert}>{error}</InlineAlert>;
  if (!repos || !repos.length) return emptyState;

  // Repos that actually have changes; if none, show the empty state.
  if (!changed.length) return emptyState;

  const multi = changed.length > 1;
  if (!cur) return emptyState;
  const d = cur.diff;
  const orderedFiles = [...d.files];
  if (fileOrder === "pull-request") {
    if (sortDirection === "desc") orderedFiles.reverse();
  } else {
    const direction = sortDirection === "asc" ? 1 : -1;
    orderedFiles.sort((left, right) => {
      const result =
        fileOrder === "changes"
          ? left.additions + left.deletions - right.additions - right.deletions
          : left.path.localeCompare(right.path);
      return (result || left.path.localeCompare(right.path)) * direction;
    });
  }
  const reviewedFiles = localReview.reviewed;
  const reviewFiles =
    hideReviewed && reviewedFiles
      ? orderedFiles.filter((file) => !reviewedFiles.has(file.path))
      : orderedFiles;
  const aiGroups =
    grouping === "ai" &&
    groups?.repo === cur.repo &&
    groups.patch === d.rawPatch
      ? groups.groups
      : null;
  // File roles group the diff at once; the AI's groups replace them on arrival.
  const shownGroups =
    grouping !== "ai" || groupFileCount < 3
      ? undefined
      : (aiGroups ?? ruleGroups(orderedFiles.map((file) => file.path)));
  const visibleFileOrder = shownGroups
    ? (() => {
        const shown = new Set(reviewFiles.map((file) => file.path));
        const ordered = shownGroups.flatMap((group) =>
          group.files.filter((path) => shown.delete(path)),
        );
        return [...ordered, ...shown];
      })()
    : reviewFiles.map((file) => file.path);

  const toolbarContents = (
    <>
      <span {...stylex.props(styles.dim)}>
        {d.files.length} file{d.files.length === 1 ? "" : "s"}
        {groupsLoading && (
          <span role="status" aria-label="Organizing files">
            {" "}
            (organizing…)
          </span>
        )}
      </span>
      <DiffStat
        files={d.files}
        additions={d.totalAdditions}
        deletions={d.totalDeletions}
        xstyle={styles.stat}
        strong
      />
      {d.truncated && <Badge tone="warning">Truncated</Badge>}
      {handEdited.length > 0 && canSend && (
        <Button
          variant="default"
          size="sm"
          xstyle={styles.tell}
          onClick={tellAgentAboutEdits}
          title="Sends a note listing your hand-edits so they get reviewed and committed"
        >
          Tell {AGENT_NAME} about {handEdited.length} edit
          {handEdited.length === 1 ? "" : "s"}
        </Button>
      )}
      <div {...stylex.props(styles.controls, styles.end)}>
        <div ref={setDiffControlsTarget} {...stylex.props(styles.controls)} />
        {codeSettings}
        <Tooltip label="Refresh diff">
          <Button
            variant="ghost"
            size="sm"
            icon={<IconRestore size={20} />}
            onClick={() => {
              if (view === "flow") {
                void refreshFlow();
                return;
              }
              void reload();
            }}
            aria-label="Refresh diff"
          />
        </Tooltip>
      </div>
    </>
  );
  const toolbar =
    toolbarTarget === undefined ? (
      // Paint through the section's 10px top gutter. The gutter still belongs
      // to the diff below, but code cannot scroll through its empty space.
      <div
        {...stylex.props(
          styles.toolbarBand,
          multi && styles.toolbarBandUnderTabs,
        )}
      >
        <div {...stylex.props(styles.toolbar)}>{toolbarContents}</div>
      </div>
    ) : toolbarTarget ? (
      createPortal(toolbarContents, toolbarTarget)
    ) : null;

  return (
    <div
      {...stylex.props(styles.panel, multi && styles.panelUnderTabs)}
      ref={panelRef}
    >
      {multi && (
        // One repo per page, on the bar's divider: 36px plus the hairline
        // (44px on a phone), which the file headers' sticky offset above
        // counts on.
        <div {...stylex.props(styles.repoTabs)}>
          <UnderlineTabs.Root
            label="Repository"
            value={String(active)}
            onValueChange={(value) => setActive(Number(value))}
            className={stylex.props(styles.repoTabsRoot).className}
          >
            {changed.map((r, i) => (
              <UnderlineTabs.Tab
                key={r.repo}
                value={String(i)}
                count={r.diff.files.length}
              >
                {repoLabel(r.repo)}
              </UnderlineTabs.Tab>
            ))}
          </UnderlineTabs.Root>
        </div>
      )}

      {toolbar}

      <div {...stylex.props(styles.body)}>
        {showFileList &&
          fileListMode !== "hidden" &&
          orderedFiles.length > 0 && (
            <PrFileTree
              files={reviewFiles}
              mode={fileListMode}
              showFileStats={codeDisplaySettings.showFileStats}
              reviewedFiles={reviewedFiles}
              changedFiles={localReview.changed}
              onSetReviewed={localReview.setReviewed}
              groups={shownGroups}
              onOpenFile={openFlowLocation}
            />
          )}
        <div {...stylex.props(styles.main)}>
          {view === "flow" ? (
            <CodeFlow
              data={flow?.key === flowKey ? flow.data : null}
              loading={flowLoading || (flow?.key !== flowKey && !flowError)}
              error={flowError}
              onRetry={() => void refreshFlow()}
              onOpenLocation={openFlowLocation}
            />
          ) : (
            /* @pierre/diffs sizes its own generated markup, which no utility on our
         side can reach — hold it inside the panel from here. A parent toolbar
         supplies the review canvas's shared 8px inset; standalone Changes
         runs its files edge to edge under its own toolbar. */
            <div
              {...stylex.props(
                styles.diff,
                toolbarTarget === undefined && styles.diffUnderToolbar,
              )}
            >
              <CommentableDiff
                key={cur.repo}
                patch={d.rawPatch || ""}
                options={{
                  defaultExpandedFiles: 10,
                  expansionKey: `${sessionId}\0${cur.repo}`,
                  controlsTarget: diffControlsTarget,
                  diffStyle: codeDisplaySettings.diffStyle,
                  wrapLines: codeDisplaySettings.wrapLines,
                  structuralHighlighting:
                    codeDisplaySettings.structuralHighlighting,
                  showFileStats: codeDisplaySettings.showFileStats,
                  codeTheme: codeDisplaySettings.codeTheme,
                  visibleFileOrder,
                  // The sidebar owns this scrollport. Keep each file's title below its
                  // standing toolbar until the following file pushes it away.
                  stickyFileHeaders: toolbarTarget === undefined,
                  flush: toolbarTarget === undefined,
                  groups: shownGroups,
                  groupsSource: aiGroups ? "ai" : "rules",
                  groupsLoading: grouping === "ai" && groupsLoading,
                  viewedFiles: reviewedFiles,
                  changedFiles: localReview.changed,
                  onToggleViewed: (path, viewed) =>
                    localReview.setReviewed([path], viewed),
                  showGroupsStatus: false,
                  submitLabel: `Send to ${AGENT_NAME}`,
                  placeholder: `Leave feedback on these lines. ${AGENT_NAME} picks it up in this session…`,
                  disabled: !canSend,
                  disabledHint: `${AGENT_NAME} is working. You can send feedback once the current run finishes.`,
                  onSubmit: (target, text) =>
                    handleComment(cur.repo, target, text),
                  // Discarding edits the worktree — withhold it while the agent is running
                  // to avoid racing its writes.
                  onDiscard: canSend
                    ? (path, oldPath) => handleDiscard(cur.repo, path, oldPath)
                    : undefined,
                  // In-place edit mode (@pierre/diffs edit): same live-worktree gate as
                  // discard. Load pulls full file contents (the editor can't work from
                  // hunks alone); save writes back and refreshes the diff.
                  editFile: canSend
                    ? {
                        load: (file, side) =>
                          fetchWorktreeFile(
                            sessionId,
                            side === "base"
                              ? file.prevName || file.name
                              : file.name,
                            cur.repo,
                            side,
                          ),
                        save: async (path, content) => {
                          await saveWorktreeFile(
                            sessionId,
                            path,
                            content,
                            cur.repo,
                          );
                          recordHandEdit(cur.repo, path);
                          await reload();
                        },
                      }
                    : undefined,
                  // Changed images render as pictures: new side straight from the
                  // worktree, old side from the diff's merge base.
                  imageSrcs: (file) => {
                    const src = (side: "new" | "base", path: string) =>
                      `${API_BASE}/sessions/${encodeURIComponent(sessionId)}/worktree-image?repo=${encodeURIComponent(cur.repo)}&side=${side}&path=${encodeURIComponent(path)}`;
                    return {
                      oldSrc: src("base", file.prevName || file.name),
                      newSrc: src("new", file.name),
                    };
                  },
                }}
              />
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

/**
 * The Changes tab while a new workspace is still being created. A fresh
 * worktree has no changes, so it reads like any clean one: setup happens in
 * the background and is not announced here.
 */
export function ChangesNotStarted({ xstyle }: { xstyle?: StyleXStyles }) {
  return <DiffEmptyState isRunning={false} xstyle={xstyle} />;
}

/**
 * Empty state for the Changes tab. Shown both before the first fetch resolves
 * with any changes and when the worktree is genuinely clean. A workspace that
 * shipped straight to its default branch is clean because of that ship, so
 * the state says so instead of "no changes". While the agent is running we
 * surface a subtle "pulling latest" line: the diff hook polls faster then (8s
 * vs 30s idle) and changes are imminent.
 */
function DiffEmptyState({
  isRunning,
  ship,
  onShare,
  xstyle,
}: {
  isRunning: boolean;
  /** Placement in its host. */
  xstyle?: StyleXStyles;
  /** The latest direct ship, when the workspace has shipped. */
  ship?: DirectShip;
  onShare?: () => void;
}) {
  const pulling = isRunning && (
    <span {...stylex.props(styles.pulling)}>
      <Spinner />
      Pulling latest…
    </span>
  );
  if (!ship)
    return (
      <EmptyState
        xstyle={[styles.empty, xstyle]}
        icon={<IconBranches size={22} />}
        title="No file changes yet"
      >
        Changes appear here.
        {pulling}
      </EmptyState>
    );
  const shipped = !!ship.shippedAt;
  const count = ship.commits.length;
  return (
    <EmptyState
      xstyle={[styles.empty, xstyle]}
      icon={<IconRocket size={22} />}
      title={shipped ? `Shipped to ${ship.target}` : `Pushed to ${ship.target}`}
      action={
        shipped &&
        onShare && (
          <Button size="sm" onClick={onShare}>
            Share in Slack
          </Button>
        )
      }
    >
      <span {...stylex.props(styles.mono)}>{ship.sha.slice(0, 7)}</span> ·{" "}
      {count} commit
      {count === 1 ? "" : "s"} ·{" "}
      {shipped ? fullTime(ship.shippedAt!) : "confirming on the remote"}
      {pulling}
    </EmptyState>
  );
}

const styles = stylex.create({
  settings: {
    display: "flex",
    width: reviewSize.codeSettingsWidth,
    maxWidth: reviewSize.codeSettingsMax,
    flexDirection: "column",
    gap: space.s2,
    padding: space.s12,
  },
  rule: {
    marginInline: space.s8,
    marginBlock: space.s6,
    height: stroke.hairline,
    backgroundColor: color.line,
  },
  alert: { margin: space.s16 },
  dim: { color: color.dim },
  stat: { gap: space.s10 },
  tell: { marginInlineStart: space.s8 },
  controls: {
    display: "flex",
    flexShrink: 0,
    alignItems: "center",
    gap: space.s8,
  },
  end: { marginLeft: "auto" },
  // The toolbar paints through the section's 10px top gutter (its ::after).
  // It rides over the file headers (CommentableDiff, z 6), so a header its
  // file pushes off the top slides under the toolbar instead of over it.
  toolbarBand: {
    position: "sticky",
    top: diffPanelOffset.top,
    zIndex: 7,
    backgroundColor: color.panelSurface,
    "::after": {
      content: "''",
      position: "absolute",
      insetInline: 0,
      top: "100%",
      height: space.s10,
      backgroundColor: color.panelSurface,
    },
  },
  toolbarBandUnderTabs: {
    top: {
      default: diffPanelOffset.toolbarUnderTabs,
      [media.phone]: diffPanelOffset.toolbarUnderTabsPhone,
    },
  },
  toolbar: {
    display: "flex",
    height: controlHeight.xl,
    alignItems: "center",
    gap: space.s10,
    overflowX: "auto",
    borderBottomStyle: "solid",
    borderBottomWidth: stroke.hairline,
    borderBottomColor: color.divider,
    paddingInline: space.s14,
    fontSize: text.label,
    whiteSpace: "nowrap",
    scrollbarWidth: "none",
    "::-webkit-scrollbar": { display: "none" },
  },
  // A container, so the diff's toolbar can drop its note when narrow; and
  // where each file's sticky header pins, under the toolbar.
  panel: {
    containerType: "inline-size",
    display: "flex",
    minHeight: 0,
    flexDirection: "column",
    "--review-file-header-top": diffPanelOffset.fileHeader,
  },
  panelUnderTabs: {
    "--review-file-header-top": {
      default: diffPanelOffset.fileHeaderUnderTabs,
      [media.phone]: diffPanelOffset.fileHeaderUnderTabsPhone,
    },
  },
  repoTabs: {
    position: "sticky",
    top: diffPanelOffset.top,
    zIndex: 8,
    overflowX: "auto",
    borderBottomStyle: "solid",
    borderBottomWidth: stroke.hairline,
    borderBottomColor: color.divider,
    backgroundColor: color.panelSurface,
    paddingInline: space.s10,
  },
  repoTabsRoot: {
    minHeight: {
      default: controlHeight.lg,
      [media.phone]: controlHeight.touch,
    },
  },
  body: { display: "flex", minHeight: 0, minWidth: 0, flex: 1 },
  main: { minWidth: 0, flex: 1 },
  // @pierre/diffs sizes its own markup; the panel holds it from here.
  diff: {
    paddingTop: 0,
    minWidth: 0,
    maxWidth: "100%",
    overflow: "clip",
    paddingBottom: space.s24,
  },
  diffUnderToolbar: { paddingTop: space.s10 },
  pulling: {
    marginTop: space.s8,
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    gap: space.s8,
  },
  mono: { fontFamily: font.mono },
  /** The Changes tab's empty state fills the pane. */
  empty: {
    height: "100%",
    minHeight: reviewSize.changesEmptyMin,
    paddingInline: space.s16,
  },
});
