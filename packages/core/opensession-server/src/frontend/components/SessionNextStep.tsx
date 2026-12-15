import * as stylex from "@stylexjs/stylex";
import { useEffect, useState } from "react";
import { useSessionDiffResource } from "../hooks/useApiResources";
import { useDrawsNothing } from "../hooks/useDrawsNothing";
import { PR_WEBHOOK_FALLBACK_POLL_MS } from "../lib/poll";
import { sessionHasConnectedPr } from "../lib/session-prs";
import type { UnifiedSession, WSClientMessage } from "../lib/types";
import { FloatingPillButton } from "../ui/floating-pill-button";
import { color } from "../ui/tokens.stylex";
import { Tooltip } from "../ui/tooltip";
import { IconGlobe, IconImage, IconRocket } from "./icons";
import { PrStatusBar } from "./PrStatusBar";
import { useLatestDirectShip } from "./ShipActions";

/**
 * The session's next step, at the front of the reply row over the composer:
 * where the work stands and the one thing to do about it. A finished turn is
 * read at the input, so that is where "what now" goes, rather than in a card
 * in the corner of the pane.
 *
 * - Changes and no PR: the change count, then Create PR or Ship.
 * - A PR: its number and headline (checks, conflicts, review), then Fix
 *   checks, Resolve, Push or Merge, or nothing while there is only waiting.
 * - Landed: Merged, or Shipped after a direct ship, then Archive.
 * - Nothing changed: nothing.
 *
 * After the step, while there is something to open: Open portal for a
 * running Portal, and the session's assets.
 *
 * The state and the action are `PrStatusBar`'s `next` variant, so they are
 * the same derivation and the same in-flight state as everywhere else a PR's
 * action shows. This component only adds the change count, which stands for
 * the state while there is no PR. It opens the Changes page.
 */
export interface SessionNextStepProps {
  session: UnifiedSession;
  /** Prompt the session (Create PR, Ship, Fix checks). Absent while offline. */
  send?: (msg: WSClientMessage) => void;
  /** A turn is running: the state shows, the action waits for it to end. */
  running: boolean;
  refreshTick?: number;
  onArchive?: () => void;
  onOpenChanges: () => void;
  onOpenPr: () => void;
  onOpenChecks: () => void;
  /** Running Portals with a page to open, and how to open them. */
  portalCount: number;
  onOpenPortals: () => void;
  assetCount: number;
  onOpenAssets?: () => void;
}

const styles = stylex.create({
  /** Draws no box of its own: its chips are the reply row's flex items. */
  slot: { display: "contents" },
  count: { fontVariantNumeric: "tabular-nums" },
  shipped: { display: "inline-flex", color: color.green },
  faint: { color: color.faint },
  added: { color: color.green },
  removed: { color: color.red },
});

/** 240, 1.2k, 18k: the chip's width should not grow with the diff. */
function compact(n: number): string {
  if (n < 1000) return String(n);
  const k = n / 1000;
  return `${k < 10 ? k.toFixed(1).replace(/\.0$/, "") : Math.round(k)}k`;
}

export function SessionNextStep({
  session,
  send,
  running,
  refreshTick,
  onArchive,
  onOpenChanges,
  onOpenPr,
  onOpenChecks,
  portalCount,
  onOpenPortals,
  assetCount,
  onOpenAssets,
}: SessionNextStepProps) {
  // A PR carries its own state, so the worktree diff is only read without one.
  // It is the same request the Changes page makes, refetched as a turn starts
  // and ends so the count follows the work. In a worktree other chats share,
  // the server scopes it to this chat's own files (session-diff-scope.ts).
  const noPr = !sessionHasConnectedPr(session);
  const diff = useSessionDiffResource(session.id, {
    enabled: noPr,
    refreshInterval: PR_WEBHOOK_FALLBACK_POLL_MS,
    revision: `${refreshTick ?? 0}:${running ? 1 : 0}`,
  });
  const totals = diff.data?.repos.reduce(
    (sum, repo) => ({
      additions: sum.additions + (repo.diff.totalAdditions || 0),
      deletions: sum.deletions + (repo.diff.totalDeletions || 0),
      files: sum.files + (repo.diff.files?.length || 0),
    }),
    { additions: 0, deletions: 0, files: 0 },
  );
  const count =
    noPr && totals && totals.additions + totals.deletions > 0 ? (
      <Tooltip label="Open changes" side="top">
        <FloatingPillButton
          kind="chip"
          onClick={onOpenChanges}
          aria-label={`${totals.files} changed file${totals.files === 1 ? "" : "s"}, ${totals.additions} lines added, ${totals.deletions} removed. Open changes`}
        >
          <span {...stylex.props(styles.count, styles.added)}>
            +{compact(totals.additions)}
          </span>
          <span {...stylex.props(styles.count, styles.removed)}>
            −{compact(totals.deletions)}
          </span>
        </FloatingPillButton>
      </Tooltip>
    ) : null;
  // Shipped straight to the default branch and nothing new since: the work
  // has landed, so the step is Archive, as after a merge.
  const ship = useLatestDirectShip(
    noPr ? session.id : "",
    `${refreshTick ?? 0}:${running ? 1 : 0}`,
  );
  const landed = noPr && !count && !!ship && !!totals && !running;
  const shipped =
    landed && ship ? (
      <Tooltip label="Open changes" side="top">
        <FloatingPillButton kind="chip" onClick={onOpenChanges}>
          <span {...stylex.props(styles.shipped)}>
            <IconRocket size={20} />
          </span>
          <span>Shipped</span>
          <span {...stylex.props(styles.faint)}>{ship.sha.slice(0, 7)}</span>
        </FloatingPillButton>
      </Tooltip>
    ) : null;

  return (
    <>
      <PrStatusBar
        variant="next"
        sessionId={session.id}
        repo={session.repo || undefined}
        archived={session.archived}
        prs={session.prs}
        send={send}
        onOpenPrTab={onOpenPr}
        onOpenChecksTab={onOpenChecks}
        onArchive={onArchive}
        running={running}
        refreshTick={refreshTick}
        leading={count ?? shipped ?? null}
        landed={landed}
      />
      {portalCount > 0 && (
        <FloatingPillButton kind="chip" onClick={onOpenPortals}>
          <IconGlobe size={20} />
          {portalCount === 1 ? "Open portal" : `${portalCount} portals`}
        </FloatingPillButton>
      )}
      {assetCount > 0 && onOpenAssets && (
        <FloatingPillButton kind="chip" onClick={onOpenAssets}>
          <IconImage size={20} />
          {assetCount === 1 ? "1 asset" : `${assetCount} assets`}
        </FloatingPillButton>
      )}
    </>
  );
}

/**
 * The next step as the reply row mounts it: it reports whether it drew
 * anything, because the transcript clears room under the row only while
 * something is in it, and the divider before the replies needs a step to
 * divide from.
 */
export function SessionNextStepSlot({
  onShownChange,
  ...props
}: SessionNextStepProps & { onShownChange: (shown: boolean) => void }) {
  const [root, setRoot] = useState<HTMLSpanElement | null>(null);
  const empty = useDrawsNothing(root);
  const shown = root !== null && !empty;
  useEffect(() => onShownChange(shown), [shown, onShownChange]);
  useEffect(() => () => onShownChange(false), [onShownChange]);
  return (
    <span ref={setRoot} {...stylex.props(styles.slot)}>
      <SessionNextStep {...props} />
    </span>
  );
}
