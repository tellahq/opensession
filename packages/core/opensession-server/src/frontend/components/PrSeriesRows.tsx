import type React from "react";
import { useEffect, useState } from "react";
import { repoLabel } from "../lib/repo-label";
import { Button } from "../ui/button";
import { ListRow } from "../ui/list-row";
import { Tooltip } from "../ui/tooltip";
import { providerFromUrl } from "../lib/provider";
import {
  refAction,
  refChipText,
  refLabel,
  refState,
  refTone,
  type SessionPrRef,
} from "../lib/pr-refs";
import * as stylex from "@stylexjs/stylex";
import {
  prChipStyles,
  prSeriesStyles,
  PR_ROW_BG,
  PR_STATE_INK,
} from "../lib/pr-tone-classes";
import { focusStyles } from "../ui/focus-styles";
import { color, space } from "../ui/tokens.stylex";
import {
  WS_SUMMARY_ICON,
  WS_SUMMARY_LABEL,
  WS_SUMMARY_RAIL,
  wsSummary,
} from "../lib/workspace-summary-classes";
import { wsRowMarker } from "../lib/workspace.stylex";
import { IconArrowUpRight, IconPullRequest } from "./icons";
import { PrRefStagingMark, usePrRefStaging } from "./PrRefStagingMark";

/**
 * The PRs a session owns beyond the one its own branch carries, stacked under
 * the primary status strip — a feature shipped as four PRs gets four rows.
 *
 * Each row repeats the strip's anatomy one weight down: toned number chip on
 * the left where the primary's chip sits, title in the middle, toned state on
 * the right. That's the whole idea — the series should read as more of the same
 * status treatment, not as a second card stapled under the strip, so the rows
 * carry no surface of their own and take their colour from the parts that mean
 * something. Four chips crammed into the primary line was the first attempt and
 * it read as noise; a row each stays legible at four PRs.
 *
 * Kept out of PrStatusBar so the multi-PR presentation renders (and is tested)
 * without the strip's PR/git fetching.
 */

/** Ref-only, so no per-row Merge: the row opens that PR's Review tab, which has
 *  the real detail (checks, mergeability) merging needs. */
/** A row's fix: the band's action one size down, to fit a 31px row. A red
 *  state commits (solid), a status that only reports proposes (tinted). */
const ROW_ACTION_VARIANT = {
  red: "danger-strong",
  "status-red": "danger",
} as const;

export function PrSeriesRow({
  prRef,
  primaryRepo,
  onOpen,
  variant = "bar",
  sessionId,
  refreshTick,
  onPrompt,
}: {
  prRef: SessionPrRef;
  /** Summary variant: asks the session to fix this PR (its row's action). */
  onPrompt?: (content: string) => void;
  /** Summary variant: the session whose PR API reads this row's preview. */
  sessionId?: string;
  refreshTick?: number;
  /** The session's own repo. A PR inside it needs no repo hint on its chip. */
  primaryRepo?: string;
  onOpen?: (r: { repo: string; branch: string }) => void;
  variant?: "bar" | "summary";
}) {
  const tone = refTone(prRef);
  const staging = usePrRefStaging(
    variant === "summary" ? sessionId : undefined,
    prRef,
    refreshTick,
  );
  const action = variant === "summary" && onPrompt ? refAction(prRef) : null;
  const [prompted, setPrompted] = useState(false);
  useEffect(() => {
    if (!prompted) return;
    const timer = setTimeout(() => setPrompted(false), 6000);
    return () => clearTimeout(timer);
  }, [prompted]);
  const provider = providerFromUrl(prRef.url || "");
  const target = { repo: prRef.repo, branch: prRef.branch };
  const ariaLabel = `Review ${repoLabel(prRef.repo)} pull request #${prRef.number}`;
  if (variant === "summary") {
    const body = (
      <>
        <span className={WS_SUMMARY_RAIL}>
          {!staging && (
            <IconPullRequest size={20} className={WS_SUMMARY_ICON} />
          )}
        </span>
        <span className={WS_SUMMARY_LABEL}>
          {refChipText(prRef, primaryRepo)}
          {prRef.title && (
            <span {...stylex.props(styles.dim)}> · {prRef.title}</span>
          )}
        </span>
        {action ? (
          // Holds the action's room so the title truncates before it.
          <span aria-hidden="true" {...stylex.props(styles.holdRoom)}>
            <Button size="sm" tabIndex={-1}>
              {prompted ? action.pending : action.label}
            </Button>
          </span>
        ) : (
          <span {...stylex.props(wsSummary.state, PR_STATE_INK[tone])}>
            {refState(prRef)}
          </span>
        )}
      </>
    );
    // One stylex.props call, so the row's own gap and link look win by
    // argument order rather than by stylesheet order.
    const className = stylex.props(
      wsSummary.row,
      focusStyles.ring,
      wsRowMarker,
      styles.plainLink,
      styles.summaryGap,
    ).className;
    const title = refLabel(prRef);
    // The preview link takes the PR glyph's place in the rail, the way the
    // primary band leads with its globe, and the fix takes the state's place
    // on the right, the way the band ends in its action. Both sit over the
    // row rather than inside it: the row is itself a link, and links and
    // buttons do not nest.
    const withPreview = (row: React.ReactNode) =>
      staging || action ? (
        <div {...stylex.props(styles.overRow)}>
          {row}
          {staging && (
            <PrRefStagingMark
              staging={staging}
              number={prRef.number}
              xstyle={styles.previewSlot}
            />
          )}
          {action && (
            <span {...stylex.props(styles.actionSlot)}>
              <Button
                size="sm"
                variant={ROW_ACTION_VARIANT[action.tone]}
                title={refLabel(prRef)}
                disabled={prompted}
                onClick={() => {
                  onPrompt?.(action.prompt);
                  setPrompted(true);
                }}
              >
                {prompted ? action.pending : action.label}
              </Button>
            </span>
          )}
        </div>
      ) : (
        row
      );
    if (prRef.url) {
      return withPreview(
        <a
          className={className}
          href={prRef.url}
          target="_blank"
          rel="noopener"
          data-tone={tone}
          title={title}
          aria-label={ariaLabel}
          onClick={(event) => {
            if (
              !onOpen ||
              event.metaKey ||
              event.ctrlKey ||
              event.shiftKey ||
              event.altKey
            )
              return;
            event.preventDefault();
            onOpen(target);
          }}
        >
          {body}
        </a>,
      );
    }
    return withPreview(
      <ListRow
        className={className}
        data-tone={tone}
        title={title}
        aria-label={ariaLabel}
        onClick={() => onOpen?.(target)}
      >
        {body}
      </ListRow>,
    );
  }
  return (
    <div
      {...stylex.props(prSeriesStyles.row, PR_ROW_BG[tone])}
      data-tone={tone}
    >
      <ListRow
        variant="bare"
        {...stylex.props(prSeriesStyles.main, focusStyles.ringInset)}
        onClick={() => onOpen?.(target)}
        title={`${refLabel(prRef)} · open in the PR tab`}
        aria-label={ariaLabel}
      >
        <span {...stylex.props(prChipStyles(tone, "row"))}>
          {refChipText(prRef, primaryRepo)}
        </span>
        {prRef.title && (
          <span {...stylex.props(prSeriesStyles.title)}>{prRef.title}</span>
        )}
        <span {...stylex.props(prSeriesStyles.state, PR_STATE_INK[tone])}>
          {refState(prRef)}
        </span>
      </ListRow>
      {prRef.url && (
        <Tooltip label={`Open on ${provider.name}`}>
          <Button
            variant="quiet"
            size="sm"
            icon={<IconArrowUpRight size={20} />}
            render={<a href={prRef.url} target="_blank" rel="noopener" />}
            aria-label={`Open ${repoLabel(prRef.repo)} pull request #${prRef.number} on ${provider.name}`}
          />
        </Tooltip>
      )}
    </div>
  );
}

export function PrSeriesRows({
  refs,
  primaryRepo,
  onOpen,
  variant = "bar",
  sessionId,
  refreshTick,
  onPrompt,
}: {
  refs: SessionPrRef[];
  onPrompt?: (content: string) => void;
  sessionId?: string;
  refreshTick?: number;
  primaryRepo?: string;
  onOpen?: (r: { repo: string; branch: string }) => void;
  variant?: "bar" | "summary";
}) {
  if (refs.length === 0) return null;
  return (
    <>
      {refs.map((ref) => (
        <PrSeriesRow
          key={`${ref.repo} ${ref.branch}`}
          prRef={ref}
          primaryRepo={primaryRepo}
          onOpen={onOpen}
          variant={variant}
          sessionId={sessionId}
          refreshTick={refreshTick}
          onPrompt={onPrompt}
        />
      ))}
    </>
  );
}

const styles = stylex.create({
  /** 8px between a summary row's parts, after the row's own 6px. */
  summaryGap: { gap: space.s8 },
  dim: { color: color.dim },
  plainLink: { textDecorationLine: "none" },
  /** Holds the action's room so the title truncates before it. */
  holdRoom: { visibility: "hidden", display: "flex", flexShrink: 0 },
  /** The preview mark and the fix sit over the row, not inside it: the row
   *  is itself a link, and links and buttons do not nest. */
  overRow: { position: "relative", display: "flex", minWidth: 0 },
  previewSlot: {
    position: "absolute",
    left: space.s12,
    top: "50%",
    translate: "0 -50%",
  },
  actionSlot: {
    position: "absolute",
    right: space.s16,
    top: "50%",
    display: "flex",
    translate: "0 -50%",
  },
});
