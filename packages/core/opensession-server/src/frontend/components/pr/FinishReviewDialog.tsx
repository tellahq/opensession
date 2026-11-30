import { useRef, useState } from "react";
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
        widthClassName="max-w-120"
        className="desktop:bottom-4 desktop:left-auto desktop:right-4 desktop:top-auto desktop:translate-x-0 desktop:translate-y-0 desktop:origin-bottom-right"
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
          className="flex flex-col gap-1.5"
          aria-label="Review verdict"
          value={event}
          onValueChange={(value) => {
            const verdict = verdicts.find((v) => v.event === value);
            if (verdict) onEventChange(verdict.event);
          }}
        >
          {verdicts.map((verdict) => (
            <label
              key={verdict.event}
              className="flex cursor-pointer items-start gap-2.5 rounded-control border border-line bg-surface px-3 py-2.5 transition-[background-color,border-color] hover:bg-hover has-[[data-checked]]:border-accent has-[[data-checked]]:bg-accent-soft"
            >
              <Radio value={verdict.event} className="mt-px" />
              <span className="flex min-w-0 flex-col gap-0.5">
                <span className="text-label font-semibold text-fg">
                  {verdict.label}
                </span>
                <span className="text-supporting text-dim">{verdict.hint}</span>
              </span>
            </label>
          ))}
        </RadioGroup>
        <Textarea
          ref={summaryRef}
          size="sm"
          className="h-20 resize-none"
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
            <label className="flex cursor-pointer items-center gap-2.5 px-0.5">
              <Checkbox
                checked={mergeAfterReview}
                onCheckedChange={onMergeAfterReviewChange}
              />
              <span className="text-supporting text-dim">
                Squash and merge as well
              </span>
            </label>
          )}
        {event === "APPROVE" && !canMerge && onFixChecks && (
          <div className="flex items-center justify-between gap-3 rounded-control bg-red-soft px-3 py-2">
            <span className="text-supporting text-red">
              Checks must pass before you can merge.
            </span>
            <Button
              variant="danger"
              size="sm"
              className="shrink-0"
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
