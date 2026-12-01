import React, { useEffect, useRef, useState } from "react";
import * as stylex from "@stylexjs/stylex";
import { useTurnActivityPrefs } from "./TurnBlock";
import { IconChevronRight, IconCheckCircle, IconX } from "./icons";
import { cn } from "../ui/cn";
import { ListRow } from "../ui/list-row";
import { TextShimmer } from "../ui/text-shimmer";
import { msgStyles } from "../lib/msg-classes";
import { loopFoldScale, transcriptRail } from "../lib/transcript.stylex";
import { stepRow } from "../lib/transcript-rows";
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
  text,
  weight,
} from "../ui/tokens.stylex";
import { formatDuration } from "../lib/time";
import type { ReviewLoopResult } from "../lib/review-loop";
import type { ReviewSettledOutcome } from "@tellahq/opensession-protocol/notices";

/**
 * A review handoff and the work it triggered, folded like a normal turn. Once
 * settled, the closed row says what the loop concluded; opening it reveals the
 * same icon-led work rows as any other worker, followed by the final verdict.
 */
export function ReviewLoopBlock({
  prNumber,
  rounds,
  live,
  result,
  settled,
  children,
  defaultOpen = false,
  onOpenChange,
}: {
  prNumber: number | null;
  rounds: number;
  live: boolean;
  result?: ReviewLoopResult;
  /** How the transcript says the loop closed. Outranked by a live `result`,
   *  which only the final loop of an open PR carries; every earlier or
   *  merged loop keeps this durable verdict instead of a bare round count. */
  settled?: ReviewSettledOutcome | null;
  children: React.ReactNode;
  /** Opens the fold regardless of preferences (previews, tests, a fold the
   *  person opened before it remounted). Otherwise it follows Steps. */
  defaultOpen?: boolean;
  onOpenChange?: (open: boolean) => void;
}) {
  const [open, toggle] = useLoopOpen(defaultOpen, onOpenChange);
  const status = live ? "pending" : result?.status;
  const resultDetail = reviewLoopDetail(status, rounds, settled);
  // Opened, a settled loop trades its verdict for the round count: the
  // verdict then has its own row at the end of the work.
  const text =
    open && status !== "pending"
      ? reviewedIn(rounds)
      : reviewLoopText(status, rounds, settled);
  const label = [
    "Review loop",
    resultDetail,
    prNumber ? `PR #${prNumber}` : null,
  ]
    .filter(Boolean)
    .join(", ");

  return (
    <LoopDisclosure
      title="Review loop"
      text={text}
      label={label}
      live={live}
      liveLabel="Review in progress"
      open={open}
      onToggle={toggle}
    >
      {children}
      {result && !live && result.status !== "pending" && (
        <ReviewLoopResultRow result={result} rounds={rounds} />
      )}
    </LoopDisclosure>
  );
}

/**
 * Turns the agent started itself, with no person in between: a background
 * wait waking it (usually to look at CI again) or its own scheduled
 * check-back. Folded like a review loop; the last turn's answer stays outside.
 */
export function CheckBackBlock({
  rounds,
  live,
  children,
  defaultOpen = false,
  onOpenChange,
}: {
  rounds: number;
  live: boolean;
  children: React.ReactNode;
  /** Opens the fold regardless of preferences (previews, tests, a fold the
   *  person opened before it remounted). Otherwise it follows Steps. */
  defaultOpen?: boolean;
  onOpenChange?: (open: boolean) => void;
}) {
  const [open, toggle] = useLoopOpen(defaultOpen, onOpenChange);
  const detail = live ? "Working" : checkBackCount(rounds);
  return (
    <LoopDisclosure
      title="Checked back"
      text={live ? "Checking back" : `Checked back ${detail}`}
      label={`Checked back, ${detail}`}
      live={live}
      liveLabel="Check-back in progress"
      open={open}
      onToggle={toggle}
    >
      {children}
    </LoopDisclosure>
  );
}

/**
 * A whole task the agent reported on with status lines, then answered: its
 * work, statuses and check-backs, folded like one turn's work above the
 * answer that reports it.
 */
export function WorkFoldBlock({
  durationMs,
  trigger,
  children,
  defaultOpen = false,
  onOpenChange,
}: {
  durationMs?: number;
  /** The automated event that started the task, named instead of "Worked":
   *  "PR #5682 now has merge conflicts · 10m ›". */
  trigger?: string;
  children: React.ReactNode;
  defaultOpen?: boolean;
  onOpenChange?: (open: boolean) => void;
}) {
  const [open, toggle] = useLoopOpen(defaultOpen, onOpenChange);
  const duration = durationMs === undefined ? null : formatDuration(durationMs);
  const worked = duration ? `Worked for ${duration}` : "Worked";
  return (
    <LoopDisclosure
      title="Worked"
      text={trigger ?? worked}
      meta={trigger ? (duration ?? undefined) : undefined}
      label={trigger ? `${trigger}, ${worked.toLowerCase()}` : worked}
      live={false}
      liveLabel=""
      open={open}
      onToggle={toggle}
    >
      {children}
    </LoopDisclosure>
  );
}

/**
 * A loop is a fold of work, so it starts the way the Steps preference says a
 * turn's work does: open under "Open", folded otherwise. "With updates" keeps
 * it folded; that is the quiet these loops exist for. Once toggled by hand,
 * the person's choice wins over a later preference change.
 */
export function useLoopOpen(
  forceOpen: boolean,
  onOpenChange?: (open: boolean) => void,
): [boolean, () => void] {
  const { work } = useTurnActivityPrefs();
  const defaultOpen = forceOpen || work === "open";
  const [open, setOpen] = useState(defaultOpen);
  const toggled = useRef(false);
  useEffect(() => {
    if (!toggled.current) setOpen(defaultOpen);
  }, [defaultOpen]);
  const toggle = () => {
    toggled.current = true;
    const next = !open;
    onOpenChange?.(next);
    setOpen(next);
  };
  return [open, toggle];
}

function checkBackCount(rounds: number): string {
  return rounds === 1 ? "once" : `${rounds} times`;
}

/**
 * The folded row both loops share, styled like a turn's work fold: one quiet
 * gray line, "Checked back 10 times ›", whose words shimmer while it runs. The PR
 * number stays in the accessible label; the session already names its PR.
 */
function LoopDisclosure({
  title,
  text,
  meta,
  label,
  live,
  liveLabel,
  open,
  onToggle,
  children,
}: {
  title: string;
  text: string;
  /** Kept whole after `text`, which truncates first. */
  meta?: string;
  label: string;
  live: boolean;
  liveLabel: string;
  open: boolean;
  onToggle: () => void;
  children: React.ReactNode;
}) {
  return (
    <section {...stylex.props(styles.section)} aria-label={title}>
      {/* A quiet transcript row: it brightens its ink on hover rather than
          taking a wash, like the turn folds around it. */}
      <ListRow
        variant="bare"
        aria-expanded={open}
        aria-label={label}
        onClick={onToggle}
        {...stepRow(styles.heading)}
      >
        {live ? (
          // Live, the words themselves shimmer, the way a running turn fold
          // does, instead of a spinner trailing the chevron.
          <TextShimmer
            // `shimmer-truncate`: base-global.css truncates the band's copy
            // of the words too, so the sweep never uncovers the glyphs the
            // ellipsis hides. TextShimmer sets none of these properties.
            className={cn(
              "shimmer-truncate",
              stylex.props(styles.truncate, msgStyles.activityShimmer)
                .className,
            )}
          >
            {text}
          </TextShimmer>
        ) : (
          <span {...stylex.props(styles.truncate)}>{text}</span>
        )}
        {meta && <span {...stylex.props(styles.meta)}>· {meta}</span>}
        <span {...stylex.props(styles.chevron, open && styles.chevronOpen)}>
          <IconChevronRight
            size={20}
            className={stylex.props(styles.chevronGlyph).className}
          />
        </span>
      </ListRow>
      {live && (
        <span {...stylex.props(styles.srOnly)} role="status">
          {liveLabel}
        </span>
      )}
      {open && (
        // `data-progress-work`: base-global.css drops the last block's
        // bottom margin, so the section's own margin closes it (the same
        // rule ProgressStatusRow's opened work uses).
        <div {...stylex.props(styles.work)} data-progress-work="">
          {children}
        </div>
      )}
    </section>
  );
}

/** The closed row's words: one plain phrase, never "Review loop · …". */
function reviewLoopText(
  status: ReviewLoopResult["status"] | undefined,
  rounds: number,
  settled?: ReviewSettledOutcome | null,
): string {
  if (status === "pending") return "Reviewing";
  if (status === "passed") return "Review passed";
  if (status === "failed") return "Review needs changes";
  if (settled === "passed") return "Review passed";
  if (settled === "capped") return "Review handed over";
  return reviewedIn(rounds);
}

function reviewedIn(rounds: number): string {
  return `Reviewed in ${rounds} ${rounds === 1 ? "round" : "rounds"}`;
}

function reviewLoopDetail(
  status: ReviewLoopResult["status"] | undefined,
  rounds: number,
  settled?: ReviewSettledOutcome | null,
): string {
  if (status === "passed") return "Ready to merge";
  if (status === "failed") return "Needs changes";
  if (status === "pending") return "Working";
  if (settled === "passed") return "Review passed";
  if (settled === "capped") return "Over to humans";
  return `${rounds} ${rounds === 1 ? "round" : "rounds"}`;
}

function ReviewLoopResultRow({
  result,
  rounds,
}: {
  result: ReviewLoopResult;
  rounds: number;
}) {
  const facts = [
    `${rounds} ${rounds === 1 ? "round" : "rounds"}`,
    result.confidence !== undefined ? `${result.confidence}/5` : null,
    result.blocking ? `${result.blocking} blocking` : null,
    result.checksFailed
      ? `${result.checksFailed} ${result.checksFailed === 1 ? "check" : "checks"} failed`
      : null,
    result.checksPassed ? `${result.checksPassed} checks passed` : null,
  ]
    .filter(Boolean)
    .join(" · ");
  const passed = result.status === "passed";
  return (
    <div
      {...stylex.props(styles.result)}
      aria-label={passed ? "Review passed" : "Review failed"}
    >
      <span
        {...stylex.props(
          styles.resultGlyph,
          passed ? styles.resultPassed : styles.resultFailed,
        )}
      >
        {passed ? <IconCheckCircle size={20} /> : <IconX size={20} />}
      </span>
      <span {...stylex.props(styles.resultTitle)}>
        {passed ? "Ready to merge" : "Needs changes"}
      </span>
      <span {...stylex.props(styles.resultFacts)}>{facts}</span>
    </div>
  );
}

const styles = stylex.create({
  section: {
    marginInline: "auto",
    marginBottom: space.s12,
    width: "100%",
    maxWidth: geometry.sessionColumn,
  },
  /** A quiet transcript row on the step row: it brightens its ink on hover
   *  rather than taking a wash, and its hover area hangs 8px past the text. */
  heading: {
    marginInline: `-${space.s8}`,
    width: "fit-content",
    maxWidth: loopFoldScale.headingMax,
    alignItems: { default: "baseline", [media.phone]: "center" },
    gap: space.s6,
    paddingInline: space.s8,
    paddingBlock: space.s4,
    fontSize: text.itemTitle,
    lineHeight: leading.box20,
    color: {
      default: color.faint,
      ":hover": { default: color.faint, [media.hover]: color.dim },
    },
    backgroundColor: null,
    minHeight: { default: null, [media.phone]: controlHeight.touch },
  },
  truncate: {
    minWidth: 0,
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
  },
  meta: { flex: "none" },
  chevron: {
    display: "grid",
    width: controlHeight.xs,
    height: controlHeight.xs,
    flex: "none",
    placeItems: "center",
    alignSelf: "center",
    lineHeight: leading.none,
    transitionProperty: "transform, translate, scale, rotate",
    transitionTimingFunction: motion.ease,
    transitionDuration: motion.micro,
  },
  chevronOpen: { rotate: "90deg" },
  chevronGlyph: { display: "block" },
  srOnly: {
    position: "absolute",
    width: geometry.hairline,
    height: geometry.hairline,
    padding: 0,
    margin: `-${geometry.hairline}`,
    overflow: "hidden",
    clipPath: "inset(50%)",
    whiteSpace: "nowrap",
    borderWidth: 0,
  },
  work: { marginTop: space.s2 },
  result: {
    marginTop: space.s4,
    marginLeft: `-${space.s4}`,
    display: "flex",
    width: "100%",
    minWidth: 0,
    alignItems: "baseline",
    gap: space.s8,
    borderRadius: radius.control,
    backgroundColor: color.transparent,
    paddingBlock: space.s4,
    ["cornerShape"]: corner.squircle,
  },
  resultGlyph: {
    position: "relative",
    zIndex: 1,
    display: "flex",
    width: transcriptRail.stepGlyph,
    height: transcriptRail.stepGlyph,
    flex: "none",
    alignItems: "center",
    justifyContent: "center",
    alignSelf: "center",
  },
  resultPassed: { color: color.faint },
  resultFailed: { color: color.red },
  resultTitle: {
    flexShrink: 0,
    fontSize: text.itemTitle,
    lineHeight: leading.box20,
    fontWeight: weight.medium,
    color: color.dim,
  },
  resultFacts: {
    minWidth: 0,
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
    fontSize: text.label,
    lineHeight: leading.box16,
    color: color.faint,
  },
});
