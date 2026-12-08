import * as stylex from "@stylexjs/stylex";
import { AnimatePresence, motion } from "motion/react";
import { useEffect, useState } from "react";
import { UNDO_SHORTCUT_KEYS } from "../../lib/undo";
import { Button } from "../../ui/button";
import { duration, ease } from "../../ui/motion";
import { Tooltip } from "../../ui/tooltip";
import { a11y } from "../../ui/visually-hidden";
import { prScale } from "../../lib/prs.stylex";
import { IconUndo } from "../icons";

/**
 * Whole seconds left until `deadline`, re-rendered on each second boundary
 * rather than on a free-running interval, so the digit flips exactly when
 * the value changes and never twice for one value.
 */
function useSecondsLeft(deadline: number | null): number | null {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (deadline == null) return;
    setNow(Date.now());
    let timer: ReturnType<typeof setTimeout> | undefined;
    const arm = () => {
      const remaining = deadline - Date.now();
      if (remaining <= 0) return;
      timer = setTimeout(
        () => {
          setNow(Date.now());
          arm();
        },
        remaining % 1000 || 1000,
      );
    };
    arm();
    return () => clearTimeout(timer);
  }, [deadline]);
  if (deadline == null) return null;
  return Math.max(1, Math.ceil((deadline - now) / 1000));
}

/**
 * The undo glyph that sits in front of the merge button during its
 * five-second window. The merge button itself stays put and counts the
 * seconds down (`MergingLabel`), so cancelling never moves the thing the
 * user just pressed.
 */
export function MergeUndoControl({
  onUndo,
  compact = false,
}: {
  onUndo: () => void;
  compact?: boolean;
}) {
  return (
    <Tooltip label="Undo merge" shortcut={UNDO_SHORTCUT_KEYS}>
      <Button
        variant="ghost"
        size={compact ? "sm" : "md"}
        aria-label="Undo merge"
        onClick={onUndo}
        icon={<IconUndo size={20} />}
        iconTone="full"
        xstyle={styles.keep}
      />
    </Tooltip>
  );
}

/**
 * The merge button's label while a merge is pending: "Merging in 3" with the
 * digit rolling down each second through the undo window, then "Merging…"
 * once the merge has fired (or when there is no deadline to count to).
 */
export function MergingLabel({
  deadline = null,
  subject,
}: {
  /** When the merge fires; drives the countdown. */
  deadline?: number | null;
  /** What is merging, e.g. "stack" for "Merging stack in 3". */
  subject?: string;
}) {
  const seconds = useSecondsLeft(deadline);
  const verb = subject ? `Merging ${subject}` : "Merging";
  if (seconds == null)
    return <span {...stylex.props(styles.label)}>{verb}…</span>;
  return (
    <span {...stylex.props(styles.label)}>
      <span aria-hidden>{verb} in </span>
      <span aria-hidden {...stylex.props(styles.slot)}>
        {/* Each digit rolls down through the slot as the next one takes
            its place, the way a mechanical counter turns. */}
        <AnimatePresence initial={false} mode="popLayout">
          <motion.span
            key={seconds}
            {...stylex.props(styles.digit)}
            initial={{ y: "-100%", opacity: 0 }}
            animate={{ y: 0, opacity: 1 }}
            exit={{ y: "100%", opacity: 0 }}
            transition={{ type: "tween", duration: duration.base, ease }}
          >
            {seconds}
          </motion.span>
        </AnimatePresence>
      </span>
      <span {...stylex.props(a11y.visuallyHidden)}>
        {verb} in {seconds}s
      </span>
    </span>
  );
}

const styles = stylex.create({
  keep: { flexShrink: 0 },
  /** Centred on the cap band like Button's own plain-string label, which an
   *  element child does not get. */
  label: { textBox: "trim-both cap alphabetic", whiteSpace: "nowrap" },
  /** One digit wide, so the count rolls through a fixed slot. Inline-flex
   *  rather than inline-block: with overflow hidden an inline-block sits on
   *  its bottom edge instead of the text's baseline. */
  slot: {
    position: "relative",
    display: "inline-flex",
    width: prScale.digit,
    overflow: "hidden",
    fontVariantNumeric: "tabular-nums",
  },
  digit: { display: "inline-block" },
});
