import type React from "react";
import { useEffect, useRef, useState } from "react";
import type { Provider } from "../../lib/provider";
import type { checkClass } from "../../lib/pr-status-derive";
import * as stylex from "@stylexjs/stylex";
import type { StyleXStyles } from "@stylexjs/stylex";
import { CHECK_TEXT, pulseStyles } from "../../lib/pr-tone-classes";
import { SELECTABLE } from "../../ui/dialog-styles";
import { focusStyles } from "../../ui/focus-styles";
import { sx } from "../../ui/sx";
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
} from "../../ui/tokens.stylex";
import { section } from "../../ui/section";
import { prScale } from "../../lib/prs.stylex";
import type {
  GitStatusInfo,
  PrCheck,
  PrDetails,
  PrFile,
  PrReviewer,
  WSClientMessage,
} from "../../lib/types";
import {
  IconCheck,
  IconChevronRight,
  IconFile,
  IconPlus,
  IconX,
} from "../icons";
import { CheckRow } from "./CheckRow";
import { GitStatusRows } from "./GitStatus";
import { CommitIcon } from "./PrViews";
import { FileRow, ReviewerRow } from "./PrRows";
import { DiffStat } from "../DiffStat";
import { InlineAlert } from "../../ui/state";
import { Button } from "../../ui/button";
import { ListRow } from "../../ui/list-row";

/**
 * The Overview page's metadata column: status, reviewers, checks, commits, the
 * changed files and the sessions on the branch, in the order a reviewer asks
 * about them. Everything countable about a pull request belongs here rather
 * than in the header, which stays one line of identity.
 *
 * Checks and commits used to be top-level tabs of the review canvas. They are
 * rollup rows here that expand in place, because they answer a question
 * ("is it green?", "what landed?") rather than being a place you go.
 *
 * The same component renders stacked above the conversation when the panel is
 * too narrow for a column, so every section has to read as a standalone block
 * at both widths.
 */
export function ReviewRail({
  pr,
  git,
  sessionId,
  repo,
  provider,
  caps,
  checkSummary,
  send,
  onRefresh,
  onMerge,
  merging,
  mergeScheduled,
  mergeError,
  onMarkReady,
  markingReady,
  merge,
  onOpenFile,
  onOpenFiles,
  onStartSession,
  focusChecksSeq,
  compact,
  showStatus = true,
  xstyle,
}: {
  pr: PrDetails;
  git: GitStatusInfo | null;
  sessionId: string;
  repo?: string;
  provider: Provider;
  caps: { checks: boolean; reviewers: boolean; commitNotes: boolean };
  checkSummary: {
    passed: number;
    failed: number;
    pending: number;
    total: number;
    checks: PrCheck[];
    deployments: PrCheck[];
  };
  send?: (msg: WSClientMessage) => void;
  onRefresh: () => Promise<void> | void;
  onMerge?: () => void;
  merging?: boolean;
  mergeScheduled?: boolean;
  mergeError?: string | null;
  onMarkReady?: () => void;
  markingReady?: boolean;
  merge?: Parameters<typeof GitStatusRows>[0]["merge"];
  /** Reveal one file in the Files changed page. */
  onOpenFile: (path: string) => void;
  /** Go to the Files changed page. */
  onOpenFiles: () => void;
  /** Open a new session tab in the PR's workspace. */
  onStartSession?: () => void;
  /**
   * A check chip elsewhere in the app asked for the checks. Bumped per click,
   * so asking twice re-reveals the section after the reader scrolled away.
   */
  focusChecksSeq?: number;
  /** Stacked above the conversation rather than beside it: keep it short. */
  compact?: boolean;
  /** False while the overview's merge box carries the status instead. */
  showStatus?: boolean;
  /** Placement in the overview (its column width). */
  xstyle?: StyleXStyles;
}) {
  const [checksOpen, setChecksOpen] = useState(false);
  const [commitsOpen, setCommitsOpen] = useState(false);
  const [filesOpen, setFilesOpen] = useState(!compact);
  const [allFiles, setAllFiles] = useState(false);
  const checksRef = useRef<HTMLElement | null>(null);
  useEffect(() => {
    if (!focusChecksSeq) return;
    setChecksOpen(true);
    checksRef.current?.scrollIntoView({ block: "center" });
  }, [focusChecksSeq]);

  const reviewers = pr.reviewers || [];
  const commits = pr.commits || [];
  const files = pr.files || [];
  const shownFiles = allFiles ? files : files.slice(0, 8);

  return (
    // Phone: one inset card of one-line answers, as the grouped rows of a
    // native settings list. Each row names its own subject, so the section
    // titles stay for screen readers only.
    <aside {...stylex.props(styles.rail, xstyle)}>
      {showStatus && (
        <RailSection title="Status">
          <GitStatusRows
            git={git}
            pr={pr}
            sessionId={sessionId}
            repo={repo}
            send={send}
            onRefresh={onRefresh}
            onMerge={onMerge}
            merging={merging}
            mergeScheduled={mergeScheduled}
            onMarkReady={onMarkReady}
            markingReady={markingReady}
            merge={merge}
          />
          {mergeError && (
            <InlineAlert appearance="plain" xstyle={styles.mergeError}>
              {mergeError}
            </InlineAlert>
          )}
        </RailSection>
      )}

      {caps.reviewers && reviewers.length > 0 && (
        <RailSection title="Reviewers">
          {reviewers.map((reviewer: PrReviewer) => (
            <ReviewerRow
              key={reviewer.login}
              reviewer={reviewer}
              provider={provider}
            />
          ))}
        </RailSection>
      )}

      {caps.checks && checkSummary.total > 0 && (
        <RailSection title="Checks" ref={checksRef}>
          <RollupRow
            open={checksOpen}
            onToggle={() => setChecksOpen((o) => !o)}
            icon={
              <span {...stylex.props(CHECK_TEXT[checksRank(checkSummary)])}>
                {checkSummary.failed > 0 ? (
                  <IconX size={20} />
                ) : checkSummary.pending > 0 ? (
                  <span data-pulse {...stylex.props(pulseStyles.live)}>
                    ●
                  </span>
                ) : (
                  <IconCheck size={20} />
                )}
              </span>
            }
            label={
              checkSummary.failed > 0
                ? "Some checks failed"
                : checkSummary.pending > 0
                  ? "Checks running"
                  : "All checks passed"
            }
            trailing={
              <span {...stylex.props(styles.counts)}>
                {checkSummary.passed > 0 && (
                  <span {...stylex.props(styles.green)}>
                    {checkSummary.passed}
                  </span>
                )}
                {checkSummary.failed > 0 && (
                  <span {...stylex.props(styles.red)}>
                    {checkSummary.failed}
                  </span>
                )}
                {checkSummary.pending > 0 && (
                  <span {...stylex.props(styles.yellow)}>
                    {checkSummary.pending}
                  </span>
                )}
              </span>
            }
          />
          {checksOpen && (
            <div {...stylex.props(styles.detail)}>
              {checkSummary.deployments.length > 0 && (
                <RailGroupLabel>Deployments</RailGroupLabel>
              )}
              {checkSummary.deployments.map((check, index) => (
                <CheckRow check={check} key={`d${index}`} />
              ))}
              {checkSummary.deployments.length > 0 &&
                checkSummary.checks.length > 0 && (
                  <RailGroupLabel>Checks</RailGroupLabel>
                )}
              {checkSummary.checks.map((check, index) => (
                <CheckRow check={check} key={`c${index}`} />
              ))}
            </div>
          )}
        </RailSection>
      )}

      {commits.length > 0 && (
        <RailSection title="Commits">
          <RollupRow
            open={commitsOpen}
            onToggle={() => setCommitsOpen((o) => !o)}
            icon={
              <span {...stylex.props(styles.faint)}>
                <CommitIcon />
              </span>
            }
            label={`${commits.length} commit${commits.length === 1 ? "" : "s"}`}
          />
          {commitsOpen && (
            <div {...stylex.props(styles.detail, styles.commits)}>
              {commits.map((commit) => (
                <div {...stylex.props(styles.commit)} key={commit.oid}>
                  <span {...stylex.props(styles.grow)}>
                    <span
                      {...stylex.props(styles.line, styles.commitTitle)}
                      title={commit.messageHeadline}
                    >
                      {commit.messageHeadline}
                    </span>
                    <span
                      {...stylex.props(styles.line, styles.meta, styles.faint)}
                    >
                      {commit.author}
                    </span>
                    {caps.commitNotes &&
                      commit.notes?.map((note) => (
                        <span {...sx(styles.note, SELECTABLE)} key={note.ref}>
                          {note.text}
                        </span>
                      ))}
                  </span>
                  <code
                    {...stylex.props(styles.keep, styles.meta, styles.faint)}
                  >
                    {commit.oid.slice(0, 7)}
                  </code>
                </div>
              ))}
            </div>
          )}
        </RailSection>
      )}

      {files.length > 0 && (
        <RailSection title="Files">
          <RollupRow
            open={filesOpen}
            onToggle={() => setFilesOpen((o) => !o)}
            icon={<IconFile size={20} {...stylex.props(styles.faint)} />}
            label={`${files.length} file${files.length === 1 ? "" : "s"}`}
            trailing={
              <span {...stylex.props(styles.meta)}>
                <DiffStat
                  files={files}
                  additions={pr.additions}
                  deletions={pr.deletions}
                />
              </span>
            }
          />
          {filesOpen && (
            <div {...stylex.props(styles.detail)}>
              {shownFiles.map((file: PrFile) => (
                <FileRow
                  file={file}
                  key={file.path}
                  onClick={() => onOpenFile(file.path)}
                />
              ))}
              <div {...stylex.props(styles.fileActions)}>
                {files.length > 8 && (
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => setAllFiles((o) => !o)}
                  >
                    {allFiles ? "Show fewer" : `Show all ${files.length}`}
                  </Button>
                )}
                <Button variant="ghost" size="sm" onClick={onOpenFiles}>
                  Open files changed
                </Button>
              </div>
            </div>
          )}
        </RailSection>
      )}

      {onStartSession && (
        <RailSection title="Sessions">
          <ListRow
            variant="bare"
            {...stylex.props(styles.row, styles.rowWash, focusStyles.ringInset)}
            onClick={onStartSession}
            title="Open a new session tab on this pull request"
          >
            <span {...stylex.props(styles.slot)}>
              <IconPlus size={20} {...stylex.props(styles.faint)} />
            </span>
            <span {...stylex.props(styles.label)}>New session</span>
            <IconChevronRight
              size={20}
              {...stylex.props(styles.keep, styles.faint)}
            />
          </ListRow>
        </RailSection>
      )}
    </aside>
  );
}

function checksRank(summary: {
  failed: number;
  pending: number;
}): ReturnType<typeof checkClass> {
  if (summary.failed > 0) return "check-failure";
  if (summary.pending > 0) return "check-pending";
  return "check-success";
}

function RailSection({
  title,
  action,
  children,
  ref,
}: {
  title: string;
  action?: React.ReactNode;
  children: React.ReactNode;
  ref?: React.Ref<HTMLElement>;
}) {
  return (
    <section {...stylex.props(styles.section)} ref={ref}>
      <div {...stylex.props(styles.sectionHead)}>
        <h3 {...stylex.props(section.label, styles.sectionTitle)}>{title}</h3>
        {action}
      </div>
      {children}
    </section>
  );
}

function RailGroupLabel({ children }: { children: React.ReactNode }) {
  return <div {...stylex.props(styles.groupLabel)}>{children}</div>;
}

/** A one-line summary that opens its own detail in place. */
function RollupRow({
  open,
  onToggle,
  icon,
  label,
  trailing,
}: {
  open: boolean;
  onToggle: () => void;
  icon: React.ReactNode;
  label: string;
  trailing?: React.ReactNode;
}) {
  // The toggle covers the whole row; the trailing slot sits above it so a
  // control there (the diffstat's breakdown) is not nested in a button.
  return (
    <div {...stylex.props(styles.row, styles.rowWash, styles.rollup)}>
      {/* The row's own div carries the wash, so the toggle laid over it
          keeps the row's focus ring and target but not a second one. */}
      <ListRow
        variant="bare"
        {...stylex.props(styles.toggle, focusStyles.ringInset)}
        onClick={onToggle}
        aria-expanded={open}
        aria-label={label}
      />
      <span {...stylex.props(styles.slot)}>{icon}</span>
      <span aria-hidden {...stylex.props(styles.label)}>
        {label}
      </span>
      {trailing && <span {...stylex.props(styles.trailing)}>{trailing}</span>}
      <IconChevronRight
        size={20}
        {...stylex.props(styles.keep, styles.faint, open && styles.turned)}
      />
    </div>
  );
}

const truncate = {
  overflow: "hidden",
  textOverflow: "ellipsis",
  whiteSpace: "nowrap",
} as const;

const styles = stylex.create({
  /** Phone: one inset card of one-line answers. */
  rail: {
    borderRadius: { default: null, [media.phone]: radius.xl },
    ["cornerShape"]: corner.squircle,
    backgroundColor: { default: null, [media.phone]: color.panel },
    paddingInline: { default: null, [media.phone]: space.s8 },
    paddingBlock: { default: null, [media.phone]: space.s4 },
  },
  mergeError: { margin: 0, paddingInline: space.s8, paddingTop: space.s4 },
  counts: {
    display: "inline-flex",
    gap: space.s6,
    fontSize: text.meta,
    fontWeight: weight.regular,
    fontVariantNumeric: "tabular-nums",
  },
  green: { color: color.green },
  red: { color: color.red },
  yellow: { color: color.yellow },
  faint: { color: color.faint },
  meta: { fontSize: text.meta, fontWeight: weight.regular },
  detail: { marginTop: space.s4 },
  commits: { display: "flex", flexDirection: "column", gap: space.s6 },
  commit: {
    display: "flex",
    alignItems: "flex-start",
    gap: space.s8,
    paddingInline: space.s6,
  },
  grow: { minWidth: 0, flex: 1 },
  line: { display: "block", ...truncate },
  commitTitle: { fontSize: text.label, color: color.fg },
  note: {
    marginTop: space.s4,
    display: "block",
    whiteSpace: "pre-wrap",
    fontSize: text.label,
    fontWeight: weight.regular,
    lineHeight: leading.relaxed,
    color: color.dim,
  },
  keep: { flexShrink: 0 },
  fileActions: {
    display: "flex",
    alignItems: "center",
    gap: space.s4,
    paddingTop: space.s6,
  },
  section: {
    scrollMarginTop: space.s48,
    borderBottomStyle: "solid",
    borderBottomWidth: { default: stroke.hairline, ":last-child": 0 },
    borderBottomColor: { default: color.line, [media.phone]: color.divider },
    paddingTop: {
      default: space.s16,
      ":first-child": { default: 0, [media.phone]: space.s4 },
      [media.phone]: space.s4,
    },
    paddingBottom: { default: space.s16, [media.phone]: space.s4 },
  },
  /** Each row names its own subject on a phone, so the titles stay for
   *  screen readers only there. */
  sectionHead: {
    marginBottom: { default: space.s6, [media.phone]: `-${geometry.hairline}` },
    display: "flex",
    alignItems: "center",
    gap: space.s8,
    paddingInline: { default: space.s4, [media.phone]: 0 },
    position: { default: null, [media.phone]: "absolute" },
    width: { default: null, [media.phone]: geometry.hairline },
    height: { default: null, [media.phone]: geometry.hairline },
    overflow: { default: null, [media.phone]: "hidden" },
    clip: { default: null, [media.phone]: "rect(0, 0, 0, 0)" },
    whiteSpace: { default: null, [media.phone]: "nowrap" },
  },
  // Placement only: the label itself is section.label (ui/section.ts).
  sectionTitle: { margin: 0 },
  groupLabel: {
    paddingInline: space.s6,
    paddingBottom: space.s4,
    paddingTop: space.s8,
    fontSize: text.meta,
    fontWeight: weight.strong,
    color: color.faint,
  },
  /** The rail's one-line summaries, whether they expand in place or lead
   *  somewhere. */
  row: {
    display: "flex",
    width: "100%",
    minHeight: { default: null, [media.phone]: controlHeight.touch },
    alignItems: "center",
    gap: space.s8,
    borderRadius: radius.control,
    ["cornerShape"]: corner.squircle,
    borderWidth: 0,
    paddingInline: space.s6,
    paddingBlock: space.s6,
    textAlign: "left",
    fontSize: text.label,
    color: color.fg,
  },
  rowWash: {
    backgroundColor: {
      default: color.transparent,
      ":hover": { default: color.transparent, [media.hover]: color.hover },
    },
    transitionProperty:
      "color, background-color, border-color, outline-color, text-decoration-color, fill, stroke",
    transitionDuration: motion.micro,
    transitionTimingFunction: motion.ease,
  },
  rollup: { position: "relative" },
  /** The toggle covers the whole row; the row's own div carries the wash,
   *  so the toggle keeps the row's focus ring and target but not a second
   *  wash. */
  toggle: {
    position: "absolute",
    inset: 0,
    borderRadius: radius.control,
    ["cornerShape"]: corner.squircle,
    padding: 0,
  },
  slot: {
    display: "inline-flex",
    width: space.s16,
    flexShrink: 0,
    alignItems: "center",
    justifyContent: "center",
  },
  label: { minWidth: 0, flex: 1, ...truncate, fontWeight: weight.medium },
  /** Above the toggle, so a control there (the diffstat's breakdown) is not
   *  nested in a button; the rest of it lets clicks through to the row. */
  trailing: {
    pointerEvents: { default: "none", ":has(button)": "auto" },
    position: "relative",
    zIndex: 1,
  },
  turned: { rotate: "90deg" },
});
