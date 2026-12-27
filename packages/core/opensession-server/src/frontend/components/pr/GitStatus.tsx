import type React from "react";
import * as stylex from "@stylexjs/stylex";
import { color, space } from "../../ui/tokens.stylex";
import { AGENT_NAME } from "../../lib/brand";
import {
  type GitDotTone,
  type GitTask,
  gitTasks,
  useGitTaskRunner,
} from "../../lib/pr-git-tasks";
import { deriveStatus } from "../../lib/pr-status-derive";
import { GIT_DOT_TONE, gitStyles } from "../../lib/pr-tone-classes";
import type {
  GitStatusInfo,
  PrDetails,
  WSClientMessage,
} from "../../lib/types";
import { Button } from "../../ui/button";
import { InlineAlert } from "../../ui/state";
import { Dot } from "../../ui/status";
import { MergeUndoTooltip, MergingLabel } from "./MergeUndoControl";
import { deferredMergeKey } from "../../lib/deferred-merge";
import { useDeferredMergeDeadline } from "../../hooks/useDeferredMerge";
import {
  MERGE_CHOICE_LABEL,
  MERGE_CHOICE_SHORT,
  MERGE_CHOICE_TITLE,
  type MergeChoice,
} from "../../lib/merge-choices";
import { Menu, MENU_ICON, MenuLabel } from "../../ui/menu";
import {
  IconChevronDown,
  IconClock,
  IconGitMerge,
  IconUndo,
  IconWarningTriangle,
  IconX,
} from "../icons";

export type GitStatusRowsProps = {
  git: GitStatusInfo | null;
  pr: PrDetails | null;
  sessionId: string;
  repo?: string;
  send?: (msg: WSClientMessage) => void;
  onRefresh: () => Promise<void> | void;
  onMerge?: () => void;
  merging?: boolean;
  mergeScheduled?: boolean;
  onMarkReady?: () => void;
  markingReady?: boolean;
  /** Squash, auto-merge and force merge, from mergeChoices(). When set, it
   *  replaces the plain `onMerge` button with the button plus a menu. */
  merge?: {
    primary: MergeChoice | null;
    all: MergeChoice[];
    onChoose: (choice: MergeChoice) => void;
    /** An auto-merge toggle is in flight. */
    busy?: boolean;
  };
  /** Draw the merge action as the page's primary button rather than the
   *  row's quiet plate: the overview's merge box leads with it. */
  emphasis?: boolean;
};

export interface GitStatusRow {
  key: string;
  label: string;
  tone: GitDotTone;
  action?: React.ReactNode;
}

/**
 * The rows GitStatusRows draws, for a surface that lays them out itself. The
 * first row is the pull request's own state ("Ready to merge", "Merge
 * conflicts") with its one action; the rest are the branch's local/remote
 * discrepancies. `notes` is the prompted/error line under them.
 */
export function useGitStatusRows({
  git,
  pr,
  sessionId,
  repo,
  send,
  onRefresh,
  onMerge,
  merging,
  mergeScheduled,
  onMarkReady,
  markingReady,
  merge,
  emphasis,
}: GitStatusRowsProps) {
  const runner = useGitTaskRunner({ sessionId, repo, send, onRefresh });
  const { prompted, error } = runner;
  const mergeDeadline = useDeferredMergeDeadline(deferredMergeKey(pr?.url));

  const base = pr?.baseRefName || git?.baseBranch || "main";
  const tasks = gitTasks(git, pr, base);
  const task = (key: GitTask["key"]) => tasks.find((t) => t.key === key);

  const rows: GitStatusRow[] = [];

  if (pr) {
    const status = deriveStatus(pr);
    const conflicts = task("conflicts");
    const resolveAction =
      conflicts && runner.runnable(conflicts) ? (
        <Button variant="soft" size="sm" onClick={() => runner.run(conflicts)}>
          {conflicts.action}
        </Button>
      ) : undefined;
    const readyAction =
      pr.state === "OPEN" && pr.isDraft && onMarkReady ? (
        <Button
          variant="soft"
          size="sm"
          onClick={onMarkReady}
          disabled={markingReady}
          title="Mark this pull request ready for review"
        >
          {markingReady ? "Marking ready…" : "Ready for review"}
        </Button>
      ) : undefined;
    rows.push({
      key: "pr-status",
      label: status.qualifier || status.label,
      tone: status.tone,
      action:
        resolveAction ||
        readyAction ||
        (pr.state === "OPEN" && !pr.isDraft && merge ? (
          <MergeControl
            merge={merge}
            emphasis={emphasis}
            merging={merging}
            mergeScheduled={mergeScheduled}
            deadline={mergeDeadline}
            onUndo={onMerge}
          />
        ) : pr.state === "OPEN" && !pr.isDraft && onMerge ? (
          <PlainMergeButton
            onMerge={onMerge}
            merging={merging}
            mergeScheduled={mergeScheduled}
            deadline={mergeDeadline}
          />
        ) : undefined),
    });
  }

  if (pr?.state === "OPEN" && pr.autoMerge) {
    rows.push({
      key: "auto-merge",
      label: `Auto-merge on${pr.autoMerge.enabledBy ? ` by ${pr.autoMerge.enabledBy}` : ""}`,
      tone: "blue",
      action: merge?.all.includes("cancel-auto") ? (
        <Button
          variant="soft"
          size="sm"
          onClick={() => merge.onChoose("cancel-auto")}
          disabled={merge.busy}
          title={MERGE_CHOICE_TITLE["cancel-auto"]}
        >
          {merge.busy ? "Cancelling…" : MERGE_CHOICE_SHORT["cancel-auto"]}
        </Button>
      ) : undefined,
    });
  }

  // Base-sync (rebase) status — lead with it so the panel answers "am I behind
  // main?" at a glance. Shown for any real feature branch (not the base branch
  // itself, not a merged PR): a reassuring green "up to date" when in sync, and
  // a prominent yellow "N behind" with a one-click Update (rebase) when not.
  if (git && git.branch && git.branch !== base && pr?.state !== "MERGED") {
    const behind = task("behind");
    rows.push({
      key: "base-sync",
      label: behind ? behind.label : `Up to date with ${base}`,
      tone: behind ? behind.tone : "green",
      action:
        behind && runner.runnable(behind) ? (
          <Button variant="soft" size="sm" onClick={() => runner.run(behind)}>
            {behind.action}
          </Button>
        ) : undefined,
    });
  }

  if (!pr) {
    rows.push({
      key: "no-pr",
      label: "No pull request",
      tone: "muted",
      action: send && (
        <Button
          variant="soft"
          size="sm"
          onClick={() =>
            runner.promptSession(
              "create a PR",
              "Commit any remaining work, push the branch, and open a PR for it.",
            )
          }
        >
          Create PR
        </Button>
      ),
    });
  }
  for (const key of ["ahead", "dirty"] as const) {
    const t = task(key);
    if (!t || !runner.runnable(t)) continue;
    rows.push({
      key,
      label: t.label,
      tone: t.tone,
      action: (
        <Button
          variant="soft"
          size="sm"
          onClick={() => runner.run(t)}
          disabled={t.run === "push" && runner.pushing}
        >
          {t.run === "push" && runner.pushing ? "Pushing…" : t.action}
        </Button>
      ),
    });
  }
  const notes =
    prompted || error ? (
      <>
        {prompted && (
          <div {...stylex.props(gitStyles.note, styles.faint)}>
            Asked {AGENT_NAME} to {prompted} ✓
          </div>
        )}
        {error && (
          <InlineAlert appearance="plain" xstyle={styles.error}>
            {error}
          </InlineAlert>
        )}
      </>
    ) : null;
  return { rows, notes };
}

/**
 * Local/remote discrepancy rows for the Status card: each gets a line with one
 * action on the right. Push is a direct server-side `git push`; the judgment
 * calls (create the PR, resolve conflicts, update from base, commit stray
 * changes) prompt the session — the agent does the work, not a bare button.
 */
export function GitStatusRows(props: GitStatusRowsProps) {
  const { rows, notes } = useGitStatusRows(props);
  if (rows.length === 0) return null;

  return (
    <>
      {rows.map((row) => (
        <div key={row.key} {...stylex.props(gitStyles.row)}>
          <Dot tone={GIT_DOT_TONE[row.tone]} size="sm" xstyle={styles.dot} />
          <span {...stylex.props(gitStyles.label)}>{row.label}</span>
          {row.action}
        </div>
      ))}
      {notes}
    </>
  );
}

// Declared ahead of the module-scope icons below, which read it at import.
const iconStyles = stylex.create({ red: { color: color.red } });

const MERGE_CHOICE_ICON: Record<MergeChoice, React.ReactNode> = {
  merge: <IconGitMerge size={20} className={MENU_ICON} />,
  auto: <IconClock size={20} className={MENU_ICON} />,
  "cancel-auto": <IconX size={20} className={MENU_ICON} />,
  force: <IconWarningTriangle size={20} {...stylex.props(iconStyles.red)} />,
};

/**
 * The status row's merge action: the primary choice as a button, and the
 * rest (auto-merge, force merge) behind a chevron beside it. Cancelling
 * auto-merge has its own row, so the menu leaves it out.
 */
function MergeControl({
  merge,
  emphasis,
  merging,
  mergeScheduled,
  deadline,
  onUndo,
}: {
  merge: NonNullable<GitStatusRowsProps["merge"]>;
  emphasis?: boolean;
  merging?: boolean;
  mergeScheduled?: boolean;
  /** When a scheduled merge fires; the button counts down to it. */
  deadline: number | null;
  /** Cancels a scheduled merge; the counting button is the undo. */
  onUndo?: () => void;
}) {
  const menu = merge.all.filter((c) => c !== "cancel-auto");
  const busy = merging || mergeScheduled;
  if (!merge.primary && !menu.length) return null;
  const primary = merge.primary;
  return (
    <span {...stylex.props(styles.actions)}>
      {primary && mergeScheduled && onUndo ? (
        <MergeUndoTooltip>
          <Button
            variant={emphasis ? "success-strong" : "soft"}
            // Glyph plus label takes the default size (design system).
            icon={<IconUndo size={20} />}
            onClick={onUndo}
          >
            <MergingLabel deadline={deadline} />
          </Button>
        </MergeUndoTooltip>
      ) : primary ? (
        <Button
          variant={emphasis ? "success-strong" : "soft"}
          size="sm"
          onClick={() => merge.onChoose(primary)}
          disabled={busy || (primary === "auto" && merge.busy)}
          title={MERGE_CHOICE_TITLE[primary]}
        >
          {busy ? (
            <MergingLabel />
          ) : primary === "auto" && merge.busy ? (
            "Turning on…"
          ) : (
            MERGE_CHOICE_SHORT[primary]
          )}
        </Button>
      ) : null}
      {menu.length > (primary ? 1 : 0) && (
        <Menu.Root>
          <Menu.Trigger
            disabled={busy}
            render={
              primary ? (
                <Button
                  variant="quiet"
                  size="sm"
                  icon={<IconChevronDown size={20} />}
                  aria-label="Merge options"
                  title="Merge options"
                />
              ) : (
                <Button variant="soft" size="sm" caret title="Merge options" />
              )
            }
          >
            {primary ? undefined : "Merge"}
          </Menu.Trigger>
          <Menu.Popup align="end" sideOffset={6}>
            {menu.map((choice) => (
              <Menu.Item
                key={choice}
                onClick={() => merge.onChoose(choice)}
                tone={choice === "force" ? "danger" : undefined}
              >
                {MERGE_CHOICE_ICON[choice]}
                <MenuLabel>{MERGE_CHOICE_LABEL[choice]}</MenuLabel>
              </Menu.Item>
            ))}
          </Menu.Popup>
        </Menu.Root>
      )}
    </span>
  );
}

/** The row's plain Merge button, for callers without merge choices. While
 *  the merge waits out its undo window it counts down and is the undo. */
function PlainMergeButton({
  onMerge,
  merging,
  mergeScheduled,
  deadline,
}: {
  onMerge: () => void;
  merging?: boolean;
  mergeScheduled?: boolean;
  deadline: number | null;
}) {
  if (mergeScheduled)
    return (
      <MergeUndoTooltip>
        <Button
          variant="soft"
          // Glyph plus label takes the default size (design system).
          icon={<IconUndo size={20} />}
          onClick={onMerge}
        >
          <MergingLabel deadline={deadline} />
        </Button>
      </MergeUndoTooltip>
    );
  return (
    <Button
      variant="soft"
      size="sm"
      onClick={onMerge}
      disabled={merging}
      title="Squash and merge this pull request"
    >
      {merging ? <MergingLabel /> : "Merge"}
    </Button>
  );
}

const styles = stylex.create({
  actions: {
    display: "inline-flex",
    flexShrink: 0,
    alignItems: "center",
    gap: space.s4,
  },
  dot: { marginInline: space.s2 },
  faint: { color: color.faint },
  /** On the rows' label edge, where the "Asked … ✓" note sits. */
  error: {
    paddingTop: space.s2,
    paddingBottom: space.s6,
    paddingLeft: space.s20,
  },
});
