import { useRef, useState } from "react";
import * as stylex from "@stylexjs/stylex";
import { prScale } from "../../lib/prs.stylex";
import { SELECTABLE } from "../../ui/dialog-styles";
import { sx } from "../../ui/sx";
import {
  color,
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
import { Button } from "../../ui/button";
import { Checkbox } from "../../ui/checkbox";
import { Textarea } from "../../ui/input";
import { Modal, useEnterOnMount } from "../../ui/modal";
import { Radio, RadioGroup } from "../../ui/radio";

import { REVIEW_VERDICTS, type ReviewEvent } from "../../lib/review-verdicts";
import { InlineAlert } from "../../ui/state";

interface Props {
  prNumber: number;
  pendingCount: number;
  event: ReviewEvent;
  canGiveVerdict: boolean;
  onEventChange: (event: ReviewEvent) => void;
  defaultSummary: string;
  canMerge: boolean;
  onFixChecks?: (summary: string) => void;
  mergeAfterReview: boolean;
  onMergeAfterReviewChange: (merge: boolean) => void;
  error: string | null;
  submitting: boolean;
  submitLabel: string;
  onSubmit: (summary: string) => void;
  onClose: (summary: string) => void;
}

/**
 * The review canvas' "Finish review" dialog: pick a verdict, add an optional
 * summary, submit.
 *
 * Approving and merging are separate decisions, so they are separate controls.
 * The verdict rows are the choice; merging is an opt-in that starts off, which
 * keeps the primary action "Approve" until someone asks for more.
 *
 * The summary is held here rather than by the canvas: the canvas re-renders the
 * whole diff, and this is a field someone types a paragraph into. It is seeded
 * from `defaultSummary` and handed back on both exits, so closing the dialog
 * and reopening it still finds the draft.
 */
export function FinishReviewDialog({
  prNumber,
  pendingCount,
  event,
  onEventChange,
  canGiveVerdict,
  defaultSummary,
  canMerge,
  onFixChecks,
  mergeAfterReview,
  onMergeAfterReviewChange,
  error,
  submitting,
  submitLabel,
  onSubmit,
  onClose,
}: Props) {
  const [summary, setSummary] = useState(defaultSummary);
  const open = useEnterOnMount();
  // Without this Base UI focuses the first tabbable, which is the header's
  // close. A focus ring on the ✕ is the wrong first read for a dialog you
  // opened in order to write in it.
  const summaryRef = useRef<HTMLTextAreaElement>(null);
  const verdicts = REVIEW_VERDICTS.filter(
    (verdict) => canGiveVerdict || verdict.event === "COMMENT",
  );
  return (
    <Modal.Root open={open} onOpenChange={(next) => !next && onClose(summary)}>
      <Modal.Content
        width="lg"
        // Docked in the corner on desktop, the phone sheet otherwise.
        xstyle={styles.corner}
        initialFocus={summaryRef}
        // ⌘/Ctrl+Enter submits from anywhere in the dialog, the summary
        // included, matching the other review comment fields.
        onKeyDown={(e) => {
          if (
            e.key !== "Enter" ||
            !(e.metaKey || e.ctrlKey) ||
            e.nativeEvent.isComposing
          )
            return;
          e.preventDefault();
          if (!submitting) onSubmit(summary);
        }}
      >
        <Modal.Header
          title="Finish review"
          description={
            pendingCount > 0
              ? `Your ${pendingCount} pending comment${pendingCount === 1 ? "" : "s"} on #${prNumber} are sent with this review.`
              : `Leave a review on #${prNumber}.`
          }
        />
        <RadioGroup
          {...stylex.props(styles.verdicts)}
          aria-label="Review verdict"
          value={event}
          onValueChange={(value) => {
            const verdict = verdicts.find((v) => v.event === value);
            if (verdict) onEventChange(verdict.event);
          }}
        >
          {verdicts.map((verdict) => (
            <label key={verdict.event} {...stylex.props(styles.verdict)}>
              <Radio
                value={verdict.event}
                className={stylex.props(styles.radio).className}
              />
              <span {...stylex.props(styles.verdictText)}>
                <span {...stylex.props(styles.verdictLabel)}>
                  {verdict.label}
                </span>
                <span {...sx([styles.supporting, styles.dim], SELECTABLE)}>
                  {verdict.hint}
                </span>
              </span>
            </label>
          ))}
        </RadioGroup>
        <Textarea
          ref={summaryRef}
          size="sm"
          xstyle={styles.summary}
          placeholder={
            event === "APPROVE" || pendingCount > 0
              ? "Summary (optional)"
              : "Summary"
          }
          value={summary}
          onChange={(e) => setSummary(e.target.value)}
        />
        {event === "APPROVE" &&
          canMerge && (
            // Quieter than the verdict rows on purpose: merging is an extra you
            // opt into here, not a fourth thing to choose between.
            <label {...stylex.props(styles.merge)}>
              <Checkbox
                checked={mergeAfterReview}
                onCheckedChange={onMergeAfterReviewChange}
              />
              <span {...sx([styles.supporting, styles.dim], SELECTABLE)}>
                Squash and merge as well
              </span>
            </label>
          )}
        {event === "APPROVE" && !canMerge && onFixChecks && (
          <div {...stylex.props(styles.fix)}>
            <span {...sx([styles.supporting, styles.red], SELECTABLE)}>
              Checks must pass before you can merge.
            </span>
            <Button
              variant="danger"
              size="sm"
              xstyle={styles.keep}
              onClick={() => onFixChecks(summary)}
            >
              Fix checks
            </Button>
          </div>
        )}
        {error && <InlineAlert appearance="plain">{error}</InlineAlert>}
        <Modal.Footer>
          <Button onClick={() => onClose(summary)}>Cancel</Button>
          <Button
            variant="primary"
            onClick={() => onSubmit(summary)}
            disabled={submitting}
          >
            {submitting ? "Submitting…" : submitLabel}
          </Button>
        </Modal.Footer>
      </Modal.Content>
    </Modal.Root>
  );
}

/** Base UI's open and close states, as Modal.Content spells them. */
const STARTING = ":is([data-starting-style])";
const ENDING = ":is([data-ending-style])";

const styles = stylex.create({
  /** Desktop docks the dialog in the bottom-right corner, growing from it,
   *  so the diff it reviews stays in view. Modal.Content's own phone sheet
   *  values are restated, since this style replaces each property whole. */
  corner: {
    top: "auto",
    bottom: { default: space.s16, [media.phone]: space.s0 },
    left: { default: "auto", [media.phone]: space.s0 },
    right: { default: space.s16, [media.phone]: space.s0 },
    translate: {
      default: "none",
      [media.phone]: {
        default: "none",
        [STARTING]: "0 100%",
        [ENDING]: "0 100%",
      },
    },
    transformOrigin: { default: "bottom right", [media.phone]: "bottom" },
  },
  verdicts: { display: "flex", flexDirection: "column", gap: space.s6 },
  verdict: {
    display: "flex",
    cursor: "pointer",
    alignItems: "flex-start",
    gap: space.s10,
    borderRadius: radius.control,
    ["cornerShape"]: corner.squircle,
    borderStyle: "solid",
    borderWidth: stroke.hairline,
    borderColor: { default: color.line, ":has([data-checked])": color.accent },
    backgroundColor: {
      default: color.page,
      ":has([data-checked])": color.accentSoft,
      ":not(:has([data-checked])):hover": {
        default: color.page,
        [media.hover]: color.hover,
      },
    },
    paddingInline: space.s12,
    paddingBlock: space.s10,
    transitionProperty: "background-color, border-color",
    transitionDuration: motion.micro,
    transitionTimingFunction: motion.ease,
  },
  radio: { marginTop: geometry.hairline },
  verdictText: {
    display: "flex",
    minWidth: 0,
    flexDirection: "column",
    gap: space.s2,
  },
  verdictLabel: {
    fontSize: text.label,
    fontWeight: weight.strong,
    color: color.fg,
  },
  supporting: { fontSize: text.label, fontWeight: weight.regular },
  dim: { color: color.dim },
  red: { color: color.red },
  summary: { height: prScale.summaryField, resize: "none" },
  merge: {
    display: "flex",
    cursor: "pointer",
    alignItems: "center",
    gap: space.s10,
    paddingInline: space.s2,
  },
  fix: {
    display: "flex",
    alignItems: "center",
    justifyContent: "space-between",
    gap: space.s12,
    borderRadius: radius.control,
    ["cornerShape"]: corner.squircle,
    backgroundColor: color.redSoft,
    paddingInline: space.s12,
    paddingBlock: space.s8,
  },
  keep: { flexShrink: 0 },
});
