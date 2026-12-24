import {
  useEffect,
  useState,
  type ComponentProps,
  type ReactNode,
} from "react";
import { preloadDiffHighlighter } from "../../lib/diff-highlighter";
import type { CommentableDiffOptions } from "../../lib/commentable-diff";
import type {
  DiffFileGroup,
  PrDetails,
  PrDiffResponse,
  ReviewGuideData,
} from "../../lib/types";
import { Segmented, SegmentedOption } from "../../ui/segmented";
import * as stylex from "@stylexjs/stylex";
import { prScale } from "../../lib/prs.stylex";
import { SELECTABLE } from "../../ui/dialog-styles";
import { appBodyMarker } from "../../ui/markers.stylex";
import { sx } from "../../ui/sx";
import {
  color,
  corner,
  leading,
  media,
  radius,
  space,
  stroke,
  text,
  tracking,
  weight,
} from "../../ui/tokens.stylex";
import type { sectionsWithPatches } from "../../lib/pr-review-guide";
import { useIsPhone } from "../../hooks/useIsPhone";
import { useActiveReviewFile } from "../../hooks/useActiveReviewFile";
import {
  adjacentReviewFile,
  nextUnreviewedFile,
} from "../../lib/review-navigation";
import { Button } from "../../ui/button";
import { InlineAlert } from "../../ui/state";
import { Tooltip } from "../../ui/tooltip";
import { ResponsiveDialog } from "../../ui/sheet";
import {
  IconChevronLeft,
  IconChevronRight,
  IconFile,
  IconSidebarLeft,
  IconX,
} from "../icons";
import { CodeFlow } from "../CodeFlow";
import { CommentableDiff } from "../DeferredDiff";
import { DiffPanel } from "../DiffPanel";
import { DiffStat } from "../DiffStat";
import { PrFileTree } from "./PrFileTree";
import {
  PHONE_REVIEW_PILL,
  PHONE_REVIEW_PILL_DOCK,
} from "../../lib/phone-review-classes";

type DiffSource = "pull-request" | "worktree";
type CodeView = "all" | "guide" | "flow";
type FileTreeMode = ComponentProps<typeof PrFileTree>["mode"];
type GuideSections = ReturnType<typeof sectionsWithPatches>;

const TREE_HIDDEN_KEY = "opensession-review-file-tree-hidden";
function readTreeHidden(): boolean {
  try {
    return localStorage.getItem(TREE_HIDDEN_KEY) === "1";
  } catch {
    return false;
  }
}

interface Props {
  diffSource: DiffSource;
  fileListMode: FileTreeMode | "hidden";
  files: NonNullable<PrDetails["files"]>;
  reviewedFiles?: ReadonlySet<string>;
  changedFiles?: ReadonlySet<string>;
  onSetReviewed?: (paths: string[], reviewed: boolean) => void;
  /** The page's one grouping: guide sections, or file roles until written. */
  reviewGroups?: DiffFileGroup[];
  groupsFromGuide: boolean;
  removedFiles?: readonly string[];
  resolvedThreadCount: number;
  showReviewThreads: boolean;
  onShowReviewThreadsChange: (show: boolean) => void;
  pendingCount: number;
  reviewProvider?: string;
  onFinishReview: () => void;
  mergeAction: ReactNode;
  reviewFiles: NonNullable<PrDetails["files"]>;
  showFileStats: boolean;
  onOpenFile: (path: string) => void;
  sessionId: string;
  sessionRunning: boolean;
  canSend: boolean;
  send: ComponentProps<typeof DiffPanel>["send"];
  activeRepoId?: string;
  worktreeToolbarTarget: HTMLDivElement | null;
  onDiffSourceChange: (source: DiffSource) => void;
  codeView: CodeView;
  codeFlowData: ComponentProps<typeof CodeFlow>["data"];
  codeFlowLoading: boolean;
  codeFlowError: string | null;
  onRetryCodeFlow: () => void;
  diff: PrDiffResponse | null;
  diffOptions: CommentableDiffOptions | null;
  diffError: string | null;
  diffLoading: boolean;
  diffOutOfDate: boolean;
  onRetryDiff: () => void;
  guideLoading: boolean;
  currentGuide: ReviewGuideData | null;
  guideFailed: boolean;
  onRetryGuide: () => void;
  guideSections: GuideSections;
  /** Group the Changes view by reviewGroups. */
  groupDiff: boolean;
}

/** The changed-files page, including worktree, guide, and code-flow lenses. */
export function PrFilesPage({
  diffSource,
  fileListMode,
  files,
  reviewedFiles,
  changedFiles,
  onSetReviewed,
  reviewGroups,
  groupsFromGuide,
  removedFiles,
  resolvedThreadCount,
  showReviewThreads,
  onShowReviewThreadsChange,
  pendingCount,
  reviewProvider,
  onFinishReview,
  mergeAction,
  reviewFiles,
  showFileStats,
  onOpenFile,
  sessionId,
  sessionRunning,
  canSend,
  send,
  activeRepoId,
  worktreeToolbarTarget,
  onDiffSourceChange,
  codeView,
  codeFlowData,
  codeFlowLoading,
  codeFlowError,
  onRetryCodeFlow,
  diff,
  diffOptions,
  diffError,
  diffLoading,
  diffOutOfDate,
  onRetryDiff,
  guideLoading,
  currentGuide,
  guideFailed,
  onRetryGuide,
  guideSections,
  groupDiff,
}: Props) {
  const isPhone = useIsPhone();
  // Fetch the diff highlighter while the patch is still on its way, so the
  // files do not wait on it once it lands (lib/diff-highlighter.ts).
  useEffect(() => {
    void preloadDiffHighlighter();
  }, []);
  const [filesOpen, setFilesOpen] = useState(false);
  // The sidebar can be put away entirely; the choice sticks across reviews.
  const [treeHidden, setTreeHidden] = useState(readTreeHidden);
  const hideTree = (hidden: boolean) => {
    setTreeHidden(hidden);
    try {
      localStorage.setItem(TREE_HIDDEN_KEY, hidden ? "1" : "0");
    } catch {}
  };
  const [scroller, setScroller] = useState<HTMLElement | null>(null);
  const { activeFile, selectFile } = useActiveReviewFile(scroller);
  const paths = reviewFiles.map((file) => file.path);
  const previous = adjacentReviewFile(paths, activeFile, -1);
  const next = adjacentReviewFile(paths, activeFile, 1);
  const unreviewed = reviewedFiles
    ? nextUnreviewedFile(paths, activeFile, reviewedFiles)
    : null;
  const reviewedCount = files.filter((file) =>
    reviewedFiles?.has(file.path),
  ).length;
  // The guide reads one step at a time by default, so a large PR is a few
  // focused passes rather than one long scroll. "All steps" keeps the old view.
  const [guideStep, setGuideStep] = useState(0);
  const [guideAllSteps, setGuideAllSteps] = useState(false);
  const guideKey = currentGuide
    ? `${currentGuide.number}\0${guideSections.length}`
    : "";
  const [stepGuideKey, setStepGuideKey] = useState(guideKey);
  if (stepGuideKey !== guideKey) {
    setStepGuideKey(guideKey);
    setGuideStep(0);
  }
  const steppingGuide =
    codeView === "guide" &&
    !guideAllSteps &&
    !!currentGuide &&
    guideSections.length > 1;
  const currentStep = Math.min(
    guideStep,
    Math.max(0, guideSections.length - 1),
  );
  const stepOf = (path: string) =>
    guideSections.findIndex((section) => section.files.includes(path));
  const navigate = (path: string | null) => {
    if (!path) return;
    const step = steppingGuide ? stepOf(path) : -1;
    if (step >= 0 && step !== currentStep) {
      // The file's step has to mount before the diff can scroll to it.
      setGuideStep(step);
      requestAnimationFrame(() =>
        requestAnimationFrame(() => onOpenFile(path)),
      );
    } else onOpenFile(path);
    selectFile(path);
    setFilesOpen(false);
  };
  const showStep = (step: number) => {
    setGuideStep(step);
    scroller?.scrollTo({ top: 0 });
  };
  const navigator = (
    <PrFileTree
      files={reviewFiles}
      mode={fileListMode === "hidden" ? "tree" : fileListMode}
      showFileStats={showFileStats}
      layout={filesOpen ? "sheet" : "sidebar"}
      side="left"
      onCollapse={filesOpen ? undefined : () => hideTree(true)}
      activeFile={activeFile}
      reviewedFiles={reviewedFiles}
      changedFiles={changedFiles}
      onSetReviewed={onSetReviewed}
      groups={reviewGroups}
      leftoverTitle={
        groupsFromGuide && currentGuide?.stale
          ? "New since the guide"
          : "Everything else"
      }
      removedFiles={removedFiles}
      onOpenFile={navigate}
    />
  );

  return (
    <div
      {...stylex.props(styles.page)}
      onKeyDown={(event) => {
        if (
          diffSource !== "pull-request" ||
          codeView === "flow" ||
          event.defaultPrevented ||
          event.altKey ||
          event.ctrlKey ||
          event.metaKey ||
          event.shiftKey
        )
          return;
        if (
          event.nativeEvent
            .composedPath()
            .some(
              (target) =>
                target instanceof HTMLElement &&
                (target.matches(
                  "input, textarea, select, [role=tree], [role=treeitem], [role=dialog]",
                ) ||
                  target.isContentEditable),
            )
        )
          return;
        const path =
          event.key === "j"
            ? next
            : event.key === "k"
              ? previous
              : event.key === "n"
                ? unreviewed
                : null;
        if (!path) return;
        event.preventDefault();
        navigate(path);
      }}
    >
      {diffSource === "pull-request" && !isPhone && (
        <div {...stylex.props(styles.nav)} aria-label="Review navigation">
          {(isPhone || fileListMode === "hidden") && (
            <Tooltip label="Changed files">
              <Button
                variant="soft"
                size="sm"
                aria-label="Changed files"
                icon={<IconFile size={20} />}
                onClick={() => setFilesOpen(true)}
              />
            </Tooltip>
          )}
          <div {...sx(styles.navStats, SELECTABLE)}>
            <span {...stylex.props(styles.tabular, styles.dim)} role="status">
              {reviewedFiles
                ? `${reviewedCount}/${files.length} reviewed`
                : `${files.length} files`}
            </span>
            {/* Phone carries the same stat in its header subtitle. */}
            {diffSource === "pull-request" && !isPhone && (
              <DiffStat files={files} />
            )}
          </div>
          {treeHidden && fileListMode !== "hidden" && files.length > 0 && (
            <Tooltip label="Show changed files">
              <Button
                variant="ghost"
                size="sm"
                aria-label="Show changed files"
                icon={<IconSidebarLeft size={20} />}
                xstyle={styles.first}
                onClick={() => hideTree(false)}
              />
            </Tooltip>
          )}
          {codeView !== "flow" && (
            <>
              <Tooltip label="Previous file (K)">
                <Button
                  variant="ghost"
                  size="sm"
                  aria-label="Previous file"
                  aria-keyshortcuts="k"
                  disabled={!previous}
                  onClick={() => navigate(previous)}
                  icon={<IconChevronLeft size={20} />}
                />
              </Tooltip>
              <Tooltip label="Next file (J)">
                <Button
                  variant="ghost"
                  size="sm"
                  aria-label="Next file"
                  aria-keyshortcuts="j"
                  disabled={!next}
                  onClick={() => navigate(next)}
                  icon={<IconChevronRight size={20} />}
                />
              </Tooltip>
              {reviewedFiles && (
                <Tooltip label="Next unreviewed file (N)">
                  <Button
                    variant="ghost"
                    size="inline"
                    xstyle={styles.nextUnreviewed}
                    aria-keyshortcuts="n"
                    disabled={!unreviewed}
                    onClick={() => navigate(unreviewed)}
                  >
                    {/* Plain text at the review count's label size, not the
                        inline size's meta. */}
                    <span {...stylex.props(styles.labelSize)}>
                      Next unreviewed
                    </span>
                  </Button>
                </Tooltip>
              )}
            </>
          )}
          {pendingCount > 0 && (
            <span {...sx([styles.supporting, styles.faint], SELECTABLE)}>
              {pendingCount} pending comment{pendingCount === 1 ? "" : "s"}
            </span>
          )}
          {/* Plain text like the counts beside it, not a plate. The label
              already says which way it toggles, so no pressed state. */}
          {resolvedThreadCount > 0 && codeView !== "flow" && (
            <Button
              variant="ghost"
              size="inline"
              xstyle={styles.gapBefore}
              onClick={() => onShowReviewThreadsChange(!showReviewThreads)}
            >
              <span {...stylex.props(styles.labelSize)}>
                {showReviewThreads
                  ? "Hide resolved comments"
                  : `Show ${resolvedThreadCount} resolved`}
              </span>
            </Button>
          )}
        </div>
      )}
      <div {...stylex.props(styles.body)}>
        {filesOpen && (
          <ResponsiveDialog
            open={filesOpen}
            phone={isPhone}
            onClose={() => setFilesOpen(false)}
            label="Changed files"
            sheetXstyle={styles.filesSheet}
            modalXstyle={styles.filesModal}
          >
            <div {...stylex.props(styles.filesHead)}>
              <h2 {...stylex.props(styles.filesTitle)}>Changed files</h2>
              <Button
                variant="quiet"
                aria-label="Close files"
                icon={<IconX size={20} />}
                onClick={() => setFilesOpen(false)}
              />
            </div>
            <div {...stylex.props(styles.filesTools)}>
              <span
                {...sx(
                  [styles.supporting, styles.dim, styles.pushEnd],
                  SELECTABLE,
                )}
                role="status"
              >
                {reviewedFiles
                  ? `${reviewedCount}/${files.length} reviewed`
                  : `${files.length} files`}
              </span>
              {codeView !== "flow" && (
                <>
                  <Button
                    variant="ghost"
                    aria-label="Previous file"
                    disabled={!previous}
                    onClick={() => navigate(previous)}
                    icon={<IconChevronLeft size={20} />}
                  />
                  <Button
                    variant="ghost"
                    aria-label="Next file"
                    disabled={!next}
                    onClick={() => navigate(next)}
                    icon={<IconChevronRight size={20} />}
                  />
                </>
              )}
            </div>
            {navigator}
          </ResponsiveDialog>
        )}
        {diffSource === "pull-request" &&
          !isPhone &&
          !filesOpen &&
          !treeHidden &&
          fileListMode !== "hidden" &&
          files.length > 0 &&
          navigator}
        <main
          ref={setScroller}
          {...stylex.props(
            styles.main,
            // Room for the floating review pill to clear the last line.
            isPhone && diffSource === "pull-request" && styles.mainUnderPill,
          )}
          aria-label="File changes"
        >
          <div {...stylex.props(styles.canvas)}>
            {diffSource === "worktree" ? (
              <DiffPanel
                sessionId={sessionId}
                isRunning={sessionRunning}
                canSend={canSend}
                send={send}
                repo={activeRepoId}
                toolbarTarget={worktreeToolbarTarget}
                source="worktree"
                onSourceChange={onDiffSourceChange}
              />
            ) : codeView === "flow" ? (
              <CodeFlow
                data={codeFlowData}
                loading={codeFlowLoading}
                error={codeFlowError}
                onRetry={onRetryCodeFlow}
                onOpenLocation={onOpenFile}
              />
            ) : !diff?.patch || !diffOptions ? (
              <div {...stylex.props(styles.placeholder)}>
                {diffError ? (
                  <div {...stylex.props(styles.diffError)}>
                    <InlineAlert appearance="plain">{diffError}</InlineAlert>
                    <Button
                      variant="ghost"
                      size="sm"
                      xstyle={styles.gapBefore}
                      onClick={onRetryDiff}
                    >
                      Retry
                    </Button>
                  </div>
                ) : diffLoading ? (
                  "Loading pull request changes…"
                ) : diffOutOfDate ? (
                  "The pull request changed while loading. It will refresh automatically."
                ) : (
                  "No text diff is available for this pull request."
                )}
              </div>
            ) : codeView === "guide" ? (
              guideLoading || (!currentGuide && !guideFailed) ? (
                <>
                  <div {...stylex.props(styles.notice)}>
                    Writing the review guide… Files are grouped by type until it
                    groups the change by intent.
                  </div>
                  <CommentableDiff
                    patch={diff.patch}
                    options={{
                      ...diffOptions,
                      groups: reviewGroups,
                      groupsSource: "rules",
                    }}
                  />
                </>
              ) : guideFailed ? (
                <>
                  <div {...stylex.props(styles.notice)}>
                    Couldn't write a guide for this PR. Files are grouped by
                    type instead.
                    <Button
                      variant="ghost"
                      size="sm"
                      xstyle={styles.gapBefore}
                      onClick={onRetryGuide}
                    >
                      Retry
                    </Button>
                  </div>
                  <CommentableDiff
                    patch={diff.patch}
                    options={{
                      ...diffOptions,
                      groups: reviewGroups,
                      groupsSource: "rules",
                    }}
                  />
                </>
              ) : currentGuide ? (
                <>
                  <div {...stylex.props(styles.guideGrid, styles.guideIntro)}>
                    <div {...stylex.props(styles.guideKicker)}>
                      Review guide
                    </div>
                    <div {...stylex.props(styles.guideHead)}>
                      <div {...stylex.props(styles.guideTop)}>
                        <div {...stylex.props(styles.grow)}>
                          <h2 {...stylex.props(styles.guideTitle)}>
                            {currentGuide.sections.length} focused review step
                            {currentGuide.sections.length === 1 ? "" : "s"}
                          </h2>
                          <p {...sx(styles.guideLede, SELECTABLE)}>
                            {currentGuide.stale
                              ? "Written before the latest commits. Updating to cover them…"
                              : "Read the change by intent rather than alphabetically."}
                          </p>
                        </div>
                        {guideSections.length > 1 && (
                          <Segmented
                            label="Guide layout"
                            size="sm"
                            value={guideAllSteps ? "all" : "step"}
                            onValueChange={(next) =>
                              setGuideAllSteps(next === "all")
                            }
                          >
                            <SegmentedOption value="step">
                              One step
                            </SegmentedOption>
                            <SegmentedOption value="all">
                              All steps
                            </SegmentedOption>
                          </Segmented>
                        )}
                      </div>
                      {steppingGuide && (
                        <nav
                          aria-label="Guide steps"
                          {...stylex.props(styles.steps)}
                        >
                          {guideSections.map((section, index) => {
                            const reviewed = reviewedFiles
                              ? section.files.filter((path) =>
                                  reviewedFiles.has(path),
                                ).length
                              : 0;
                            const done =
                              !!reviewedFiles &&
                              section.files.length > 0 &&
                              reviewed === section.files.length;
                            return (
                              <Button
                                key={`${section.title}-${index}`}
                                variant={
                                  index === currentStep ? "soft" : "ghost"
                                }
                                size="sm"
                                aria-current={
                                  index === currentStep ? "step" : undefined
                                }
                                xstyle={styles.stepButton}
                                onClick={() => showStep(index)}
                              >
                                <span
                                  {...stylex.props(
                                    styles.tabular,
                                    styles.faint,
                                  )}
                                >
                                  {index + 1}
                                </span>
                                <span {...stylex.props(styles.truncate)}>
                                  {section.title}
                                </span>
                                {reviewedFiles && (
                                  <span
                                    {...stylex.props(
                                      styles.stepCount,
                                      done ? styles.green : styles.faint,
                                    )}
                                  >
                                    {reviewed}/{section.files.length}
                                  </span>
                                )}
                              </Button>
                            );
                          })}
                        </nav>
                      )}
                    </div>
                  </div>
                  {guideSections.map((section, index, all) =>
                    steppingGuide && index !== currentStep ? null : (
                      <section
                        id={`review-guide-${index}`}
                        {...stylex.props(styles.guideSection)}
                        key={`${section.title}-${index}`}
                      >
                        <div
                          {...stylex.props(
                            styles.guideGrid,
                            styles.sectionHead,
                          )}
                        >
                          <div {...stylex.props(styles.meta, styles.faint)}>
                            {String(index + 1).padStart(2, "0")} /{" "}
                            {String(all.length).padStart(2, "0")}
                          </div>
                          <div>
                            <div {...stylex.props(styles.sectionTitle)}>
                              {section.title}
                            </div>
                            <div {...sx(styles.sectionWhy, SELECTABLE)}>
                              {section.explanation}
                            </div>
                          </div>
                        </div>
                        {section.patch && (
                          <CommentableDiff
                            patch={section.patch}
                            options={diffOptions}
                          />
                        )}
                      </section>
                    ),
                  )}
                  <div {...stylex.props(styles.guideGrid, styles.guideFoot)}>
                    <div />
                    {steppingGuide && currentStep < guideSections.length - 1 ? (
                      <div {...stylex.props(styles.wrapRow, styles.gap8)}>
                        <Button
                          variant="soft"
                          icon={<IconChevronRight size={20} />}
                          onClick={() => showStep(currentStep + 1)}
                        >
                          Next: {guideSections[currentStep + 1].title}
                        </Button>
                        {reviewedFiles && onSetReviewed && (
                          <Button
                            variant="ghost"
                            onClick={() => {
                              onSetReviewed(
                                guideSections[currentStep].files.filter(
                                  (path) => !reviewedFiles.has(path),
                                ),
                                true,
                              );
                              showStep(currentStep + 1);
                            }}
                          >
                            Mark step reviewed and continue
                          </Button>
                        )}
                      </div>
                    ) : (
                      <div {...stylex.props(styles.wrapRow, styles.gap12)}>
                        <span
                          {...sx([styles.supporting, styles.dim], SELECTABLE)}
                        >
                          You've reached the end of the guide.
                        </span>
                        {reviewProvider && !isPhone && (
                          <Button
                            variant="primary"
                            size="sm"
                            onClick={onFinishReview}
                          >
                            Finish review
                            {pendingCount > 0 ? ` (${pendingCount})` : ""}
                          </Button>
                        )}
                      </div>
                    )}
                  </div>
                </>
              ) : null
            ) : (
              <CommentableDiff
                patch={diff.patch}
                options={{
                  ...diffOptions,
                  groups: groupDiff ? reviewGroups : undefined,
                  groupsSource: groupsFromGuide ? "ai" : "rules",
                  groupsLoading: groupDiff && guideLoading,
                }}
              />
            )}
          </div>
        </main>
      </div>
      {isPhone &&
        diffSource === "pull-request" && (
          // One floating pill over the diff, the way GitHub's app does it: the
          // code keeps the full height and the review actions stay in reach.
          // The green merge action rides at the end, beside Finish review.
          <div aria-label="Review actions" className={PHONE_REVIEW_PILL_DOCK}>
            <div className={PHONE_REVIEW_PILL}>
              <Button
                variant="ghost"
                aria-label={
                  reviewedFiles
                    ? `Files, ${reviewedCount} of ${files.length} reviewed`
                    : `Files, ${files.length}`
                }
                icon={<IconFile size={20} />}
                onClick={() => setFilesOpen(true)}
              >
                <span {...stylex.props(styles.tabular)}>
                  {reviewedFiles
                    ? `${reviewedCount}/${files.length}`
                    : files.length}
                </span>
              </Button>
              {reviewProvider && (
                <Button variant="primary" onClick={onFinishReview}>
                  Finish review{pendingCount > 0 ? ` (${pendingCount})` : ""}
                </Button>
              )}
              {mergeAction}
            </div>
          </div>
        )}
    </div>
  );
}

// (StyleX compiles `stylex.when.ancestor` only inline, so each key below
// spells out the new-layout condition.)

const styles = stylex.create({
  page: {
    position: "relative",
    display: "flex",
    minHeight: 0,
    flex: 1,
    flexDirection: "column",
  },
  nav: {
    display: "flex",
    flexShrink: 0,
    flexWrap: "wrap",
    alignItems: "center",
    gap: { default: space.s8, [media.phone]: space.s4 },
    paddingInline: space.s12,
    paddingBottom: space.s8,
  },
  navStats: {
    marginRight: "auto",
    display: "flex",
    alignItems: "center",
    gap: space.s10,
    fontSize: text.label,
    fontWeight: weight.regular,
  },
  tabular: { fontVariantNumeric: "tabular-nums" },
  dim: { color: color.dim },
  faint: { color: color.faint },
  green: { color: color.green },
  meta: { fontSize: text.meta, fontWeight: weight.regular },
  supporting: { fontSize: text.label, fontWeight: weight.regular },
  pushEnd: { marginRight: "auto" },
  grow: { minWidth: 0, flex: 1 },
  truncate: {
    minWidth: 0,
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
  },
  first: { order: -9999 },
  gapBefore: { marginInlineStart: space.s8 },
  nextUnreviewed: {
    marginInlineStart: space.s8,
    order: { default: null, [media.phone]: 2 },
  },
  /** Plain text at the review count's size, inside an inline Button. */
  labelSize: { fontSize: text.label },
  body: { display: "flex", minHeight: 0, flex: 1 },
  filesSheet: { height: prScale.filesSheet },
  filesModal: { height: prScale.filesModal, width: prScale.filesModalWidth },
  filesHead: {
    display: "flex",
    alignItems: "center",
    justifyContent: "space-between",
    paddingInline: space.s12,
    paddingTop: space.s8,
  },
  filesTitle: { fontSize: text.itemTitle, fontWeight: weight.medium },
  filesTools: {
    display: "flex",
    flexShrink: 0,
    alignItems: "center",
    gap: space.s8,
    paddingInline: space.s12,
    paddingBottom: space.s8,
  },
  main: {
    minWidth: 0,
    minHeight: 0,
    flex: 1,
    overflowY: "auto",
    backgroundColor: color.page,
    paddingBottom: space.s16,
  },
  mainUnderPill: { paddingBottom: prScale.pillClearance },
  canvas: {
    paddingInline: {
      default: space.s8,
      [media.phone]: 0,
      [stylex.when.ancestor(":is([data-new-layout])", appBodyMarker)]: 0,
    },
    paddingBottom: space.s8,
  },
  diffError: {
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
  },
  placeholder: {
    paddingBlock: space.s48,
    textAlign: "center",
    fontSize: text.label,
    lineHeight: leading.label,
    color: color.faint,
  },
  notice: {
    marginBottom: space.s16,
    borderRadius: radius.sm,
    ["cornerShape"]: corner.squircle,
    borderStyle: "solid",
    borderWidth: stroke.hairline,
    borderColor: color.line,
    backgroundColor: color.panel,
    paddingInline: space.s12,
    paddingBlock: space.s8,
    fontSize: text.label,
    lineHeight: leading.small,
    color: color.faint,
  },
  /** The guide's two columns: a step number, then its content. */
  guideGrid: {
    display: "grid",
    gridTemplateColumns: prScale.guideColumns,
    gap: space.s16,
    paddingInline: space.s4,
  },
  guideIntro: { marginBottom: space.s20 },
  guideKicker: {
    fontSize: text.meta,
    fontWeight: weight.medium,
    lineHeight: leading.relaxed,
    color: color.faint,
  },
  guideHead: { display: "flex", flexDirection: "column", gap: space.s12 },
  guideTop: {
    display: "flex",
    flexWrap: "wrap",
    alignItems: "flex-start",
    gap: space.s12,
  },
  guideTitle: {
    margin: 0,
    fontSize: text.itemTitle,
    fontWeight: weight.strong,
    letterSpacing: tracking.tight,
    color: color.fg,
  },
  guideLede: {
    marginTop: space.s4,
    maxWidth: prScale.guideMeasure,
    fontSize: text.label,
    lineHeight: leading.relaxed,
    color: color.dim,
  },
  steps: { display: "flex", flexWrap: "wrap", gap: space.s6 },
  stepButton: { maxWidth: prScale.guideStep },
  stepCount: {
    fontSize: text.meta,
    fontWeight: weight.regular,
    fontVariantNumeric: "tabular-nums",
  },
  guideSection: { marginBottom: space.s32, scrollMarginTop: space.s48 },
  sectionHead: { marginBottom: space.s12 },
  sectionTitle: {
    fontSize: text.itemTitle,
    fontWeight: weight.strong,
    color: color.fg,
  },
  sectionWhy: {
    marginTop: space.s4,
    fontSize: text.label,
    fontWeight: weight.regular,
    lineHeight: leading.relaxed,
    color: color.dim,
  },
  guideFoot: { marginBottom: space.s24 },
  wrapRow: { display: "flex", flexWrap: "wrap", alignItems: "center" },
  gap8: { gap: space.s8 },
  gap12: { gap: space.s12 },
});
