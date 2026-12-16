import type React from "react";
import type { PrStatusMark } from "../../lib/pr-status";
import { GIT_DOT_TONE } from "../../lib/pr-tone-classes";
import type { PrDetails, PrReviewer } from "../../lib/types";
import * as stylex from "@stylexjs/stylex";
import { prScale } from "../../lib/prs.stylex";
import { SELECTABLE } from "../../ui/dialog-styles";
import { focusStyles } from "../../ui/focus-styles";
import { appBodyMarker } from "../../ui/markers.stylex";
import { sx } from "../../ui/sx";
import {
  color,
  controlHeight,
  corner,
  geometry,
  media,
  motion,
  radius,
  space,
  stroke,
  text,
  weight,
} from "../../ui/tokens.stylex";
import { ListRow } from "../../ui/list-row";
import { Dot } from "../../ui/status";
import { IconCheck, IconClock, IconX } from "../icons";
import { type GitStatusRowsProps, useGitStatusRows } from "./GitStatus";
import { PrStateIcon } from "./PrStateIcon";

export interface MergeBoxChecks {
  passed: number;
  failed: number;
  pending: number;
  total: number;
}

/**
 * The overview's opening card, after GitHub's merge box: whether the pull
 * request can land, the one action that moves it, what still stands in the
 * way (behind the base, unpushed or uncommitted work), and a three-part
 * readout of checks, comments and approvals.
 *
 * It replaces the rail's Status section while the rail sits beside the
 * conversation. Stacked above it, the rail keeps that section and this card
 * does not render, so the status reads once at every width.
 */
export function MergeBox({
  status,
  statusMark,
  checks,
  showChecks,
  showApprovals,
  commentCount,
  onShowChecks,
  onShowComments,
  error,
  inPopover,
}: {
  status: GitStatusRowsProps;
  statusMark: PrStatusMark;
  checks: MergeBoxChecks;
  showChecks: boolean;
  showApprovals: boolean;
  commentCount: number;
  onShowChecks: () => void;
  onShowComments: () => void;
  error?: string | null;
  /** Drawn inside the bar's Merge status popover: the popup is the surface. */
  inPopover?: boolean;
}) {
  const pr = status.pr;
  const { rows, notes } = useGitStatusRows({ ...status, emphasis: true });
  if (!pr) return null;
  const lead = rows[0]?.key === "pr-status" ? rows[0] : undefined;
  const rest = lead ? rows.slice(1) : rows;
  const headline = lead?.label ?? "Open";
  return (
    <section
      aria-label="Merge status"
      {...stylex.props(
        // In a page: the conversation's own measure, so the box and the
        // description under it share both edges.
        inPopover ? styles.popover : styles.page,
      )}
    >
      <div {...stylex.props(styles.lead)}>
        <span
          aria-hidden
          {...stylex.props(styles.badge, statusMark.wash, statusMark.ink)}
        >
          <MergeStatusIcon pr={pr} tone={statusMark.tone} />
        </span>
        <div {...stylex.props(styles.grow)}>
          <h2 {...stylex.props(styles.headline)}>{headline}</h2>
          <p {...sx(styles.summary, SELECTABLE)}>{summaryLine(pr, checks)}</p>
        </div>
        {lead?.action}
      </div>
      {/* The branch's own discrepancies, one action each. Empty (and hidden)
          on a branch that is level with its remote and its base. */}
      <div {...stylex.props(styles.rows)}>
        {rest.map((row) => (
          <div key={row.key} {...stylex.props(styles.row)}>
            <Dot tone={GIT_DOT_TONE[row.tone]} size="sm" xstyle={styles.dot} />
            <span {...stylex.props(styles.rowLabel)}>{row.label}</span>
            {row.action}
          </div>
        ))}
        {notes}
      </div>
      {error && (
        <p role="alert" {...sx(styles.error, SELECTABLE)}>
          {error}
        </p>
      )}
      <div
        {...stylex.props(
          styles.readouts,
          showChecks && showApprovals
            ? styles.cols3
            : showChecks || showApprovals
              ? styles.cols2
              : styles.cols1,
        )}
      >
        {showChecks && (
          <ReadoutCell
            label="Checks"
            value={checksValue(checks)}
            onClick={checks.total > 0 ? onShowChecks : undefined}
          >
            <ChecksBar checks={checks} />
          </ReadoutCell>
        )}
        <ReadoutCell
          label="Comments"
          value={
            commentCount === 0
              ? "None yet"
              : `${commentCount} comment${commentCount === 1 ? "" : "s"}`
          }
          onClick={commentCount > 0 ? onShowComments : undefined}
        />
        {showApprovals && (
          <ReadoutCell label="Approvals" value={approvalsValue(pr)} />
        )}
      </div>
    </section>
  );
}

/** The state as one glyph: the merge box's lead, and the bar's Merge status. */
export function MergeStatusIcon({
  pr,
  tone,
}: {
  pr: Pick<PrDetails, "state" | "isDraft">;
  tone: PrStatusMark["tone"];
}) {
  if (pr.state !== "OPEN" || pr.isDraft)
    return <PrStateIcon state={pr.state} isDraft={pr.isDraft} />;
  if (tone === "green") return <IconCheck size={20} />;
  if (tone === "red") return <IconX size={20} />;
  if (tone === "yellow") return <IconClock size={20} />;
  return <PrStateIcon state={pr.state} />;
}

/** One line under the headline: what the reader would check next. */
function summaryLine(pr: PrDetails, checks: MergeBoxChecks): string {
  if (pr.state === "MERGED") return `Merged into ${pr.baseRefName}`;
  if (pr.state === "CLOSED") return "Closed without merging";
  if (pr.isDraft) return "Mark it ready for review before it can merge";
  if (pr.mergeable === "CONFLICTING")
    return `Conflicts with ${pr.baseRefName} must be resolved first`;
  if (checks.failed > 0)
    return `${checks.failed} failing check${checks.failed === 1 ? "" : "s"}`;
  const decision = (pr.reviewDecision || "").toUpperCase();
  if (decision === "CHANGES_REQUESTED") return "A reviewer asked for changes";
  if (checks.pending > 0)
    return `${checks.pending} check${checks.pending === 1 ? "" : "s"} still running`;
  if (decision === "REVIEW_REQUIRED") return "Waiting on a required review";
  return "All requirements are met";
}

function checksValue(checks: MergeBoxChecks): string {
  if (checks.total === 0) return "No checks";
  if (checks.failed > 0) return `${checks.failed} failed of ${checks.total}`;
  if (checks.pending > 0) return `${checks.pending} running of ${checks.total}`;
  return `${checks.passed} passed`;
}

function approvalsValue(pr: PrDetails): string {
  const reviewers: PrReviewer[] = pr.reviewers ?? [];
  const approved = reviewers.filter((r) => r.state === "APPROVED").length;
  const changes = reviewers.filter(
    (r) => r.state === "CHANGES_REQUESTED",
  ).length;
  if (changes > 0) return "Changes requested";
  if (approved > 0) return `${approved} approved`;
  if ((pr.reviewDecision || "").toUpperCase() === "REVIEW_REQUIRED")
    return "Review required";
  return "None yet";
}

/** The checks' share of passed, failing and running, as one thin bar. */
function ChecksBar({ checks }: { checks: MergeBoxChecks }) {
  if (checks.total === 0) return null;
  const pct = (n: number) => `${(100 * n) / checks.total}%`;
  return (
    <span aria-hidden {...stylex.props(styles.bar)}>
      <span
        {...stylex.props(styles.green)}
        style={{ width: pct(checks.passed) }}
      />
      <span
        {...stylex.props(styles.red)}
        style={{ width: pct(checks.failed) }}
      />
      <span
        {...stylex.props(styles.yellow)}
        style={{ width: pct(checks.pending) }}
      />
    </span>
  );
}

function ReadoutCell({
  label,
  value,
  onClick,
  children,
}: {
  label: string;
  value: string;
  onClick?: () => void;
  children?: React.ReactNode;
}) {
  const body = (
    <>
      <span {...stylex.props(styles.cellLabel)}>{label}</span>
      <span {...stylex.props(styles.cellValue)}>{value}</span>
      {children}
    </>
  );
  return onClick ? (
    <ListRow
      variant="bare"
      {...stylex.props(styles.cell, styles.cellButton, focusStyles.ringInset)}
      onClick={onClick}
    >
      {body}
    </ListRow>
  ) : (
    <div {...stylex.props(styles.cell)}>{body}</div>
  );
}

/** The new layout's Review is a tab of the workspace: the box runs edge to
 *  edge between two rules instead of sitting as a card. */
// (StyleX compiles `stylex.when.ancestor` only inline, so each key below
// spells out the new-layout condition.)

const truncate = {
  overflow: "hidden",
  textOverflow: "ellipsis",
  whiteSpace: "nowrap",
} as const;

const styles = stylex.create({
  popover: { width: prScale.mergeBoxPopover, minWidth: 0, maxWidth: "100%" },
  page: {
    marginInline: {
      default: "auto",
      [stylex.when.ancestor(":is([data-new-layout])", appBodyMarker)]: 0,
    },
    width: "100%",
    minWidth: 0,
    maxWidth: {
      default: geometry.pageNarrow,
      [stylex.when.ancestor(":is([data-new-layout])", appBodyMarker)]: "none",
    },
    overflow: "hidden",
    borderRadius: {
      default: radius.card,
      [stylex.when.ancestor(":is([data-new-layout])", appBodyMarker)]: 0,
    },
    ["cornerShape"]: corner.squircle,
    backgroundColor: {
      default: color.panel,
      [stylex.when.ancestor(":is([data-new-layout])", appBodyMarker)]:
        color.transparent,
    },
    borderBlockStyle: "solid",
    borderBlockWidth: {
      default: 0,
      [stylex.when.ancestor(":is([data-new-layout])", appBodyMarker)]:
        stroke.hairline,
    },
    borderBlockColor: color.divider,
  },
  lead: {
    display: "flex",
    alignItems: "center",
    gap: space.s12,
    paddingInline: space.s16,
    paddingBlock: prScale.mergeLeadPad,
  },
  badge: {
    display: "grid",
    width: controlHeight.lg,
    height: controlHeight.lg,
    flexShrink: 0,
    placeItems: "center",
    borderRadius: radius.pill,
  },
  grow: { minWidth: 0, flex: 1 },
  headline: {
    margin: 0,
    ...truncate,
    fontSize: text.body,
    fontWeight: weight.strong,
    color: color.fg,
  },
  summary: {
    margin: 0,
    ...truncate,
    fontSize: text.label,
    fontWeight: weight.regular,
    color: color.dim,
  },
  rows: {
    display: { default: null, ":empty": "none" },
    borderTopStyle: "solid",
    borderTopWidth: stroke.hairline,
    borderTopColor: color.divider,
    paddingInline: space.s8,
    paddingBlock: space.s6,
  },
  row: {
    display: "flex",
    minHeight: controlHeight.md,
    alignItems: "center",
    gap: space.s8,
    paddingInline: space.s8,
    fontSize: text.label,
    color: color.fg,
  },
  dot: { marginInline: space.s2 },
  rowLabel: { minWidth: 0, flex: 1, ...truncate },
  error: {
    margin: 0,
    paddingInline: space.s16,
    paddingBottom: space.s8,
    fontSize: text.label,
    fontWeight: weight.regular,
    color: color.red,
  },
  readouts: {
    display: "grid",
    borderTopStyle: "solid",
    borderTopWidth: stroke.hairline,
    borderTopColor: color.divider,
  },
  cols1: { gridTemplateColumns: "repeat(1, minmax(0, 1fr))" },
  cols2: { gridTemplateColumns: "repeat(2, minmax(0, 1fr))" },
  cols3: { gridTemplateColumns: "repeat(3, minmax(0, 1fr))" },
  bar: {
    marginTop: space.s8,
    display: "flex",
    height: space.s4,
    width: "100%",
    overflow: "hidden",
    borderRadius: radius.capsule,
    ["cornerShape"]: corner.squircle,
    backgroundColor: color.active,
  },
  green: { backgroundColor: color.green },
  red: { backgroundColor: color.red },
  yellow: { backgroundColor: color.yellow },
  cellLabel: {
    display: "block",
    fontSize: text.meta,
    fontWeight: weight.strong,
    color: color.faint,
  },
  cellValue: {
    marginTop: space.s2,
    display: "block",
    ...truncate,
    fontSize: text.label,
    color: color.fg,
  },
  cell: {
    display: "flex",
    minWidth: 0,
    flexDirection: "column",
    alignItems: "stretch",
    justifyContent: "flex-start",
    borderLeftStyle: "solid",
    borderLeftWidth: { default: stroke.hairline, ":first-child": 0 },
    borderLeftColor: color.divider,
    paddingInline: space.s16,
    paddingBlock: space.s10,
    textAlign: "left",
  },
  /** A cell you can open: ListRow's wash and touch height, square. */
  cellButton: {
    width: "100%",
    minHeight: { default: null, [media.phone]: controlHeight.touch },
    backgroundColor: {
      default: null,
      ":hover": { default: null, [media.hover]: color.hover },
    },
    transitionProperty:
      "color, background-color, border-color, outline-color, text-decoration-color, fill, stroke",
    transitionDuration: motion.micro,
    transitionTimingFunction: motion.ease,
  },
});
