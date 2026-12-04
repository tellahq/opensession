import React from "react";
import { motion } from "motion/react";
import type { QuickAction } from "../lib/quick-actions";
import type { ReplySuggestion } from "../lib/reply-suggestions";
import { CopyCheck, useCopy } from "../ui/copy";
import { duration, ease } from "../ui/motion";
import { Tooltip } from "../ui/tooltip";
import * as stylex from "@stylexjs/stylex";
import { color, space, stroke } from "../ui/tokens.stylex";
import { FloatingPillButton } from "../ui/floating-pill-button";
import { IconArrowUpRight, IconCopy } from "./icons";

/**
 * Quick-reply chips above the session composer: the two or three replies the
 * finished turn most likely wants, as 1-2 word pills you can pick instead of
 * typing them out. The server generates them (server/reply-suggestions.ts) and
 * only when the turn actually ended on a choice, so most turns show no row.
 *
 * The row floats over the tail of the transcript rather than sitting in flow
 * between it and the composer. In flow it opened a band of empty page every
 * time a turn ended and closed it again the moment you picked a chip, which
 * moved the composer under your hands for something optional. So it lies on
 * the conversation instead, as glass, and the transcript pays for the rows it
 * covers in bottom padding (SUGGESTIONS_CLEARANCE).
 *
 * Picking one FILLS the composer, it never sends. Two reasons, and neither is
 * timidity: the chip is a guess about what you meant, and the full sentence is
 * the thing you are agreeing to, so you should read it before it becomes your
 * message. The Desk's starter pills made the same call for the same reason
 * (lib/desk-suggestions.ts), and this row deliberately wears their shape.
 *
 * The row retires as soon as you pick one. Picking a second chip would leave
 * two contradictory instructions in one draft ("fix both" under "only step
 * 1"), and replacing instead of appending would eat whatever you had typed.
 */

/**
 * Each chip is the floating pill's small quiet form (`FloatingPillButton`
 * `kind="chip"`, ui/floating-pill): the opaque lid and floating ring every
 * pill over the transcript shares, at 28px (36px on a phone), dim at medium
 * weight, no icon.
 * Its height is fixed because SUGGESTIONS_CLEARANCE is measured from it.
 */

const FADE = `linear-gradient(to right, var(--reply-fade-start) 0, ${color.mask} ${space.s16}, ${color.mask} calc(100% - ${space.s16}), var(--reply-fade-end) 100%)`;

const styles = stylex.create({
  /** One row that scrolls sideways rather than wrapping: a second line costs
   *  the transcript real height, and these are optional. The caller floats it
   *  over the transcript, so the row spans the whole column while the chips
   *  fill only part of it: nothing but the chips takes a click. */
  row: {
    display: "flex",
    alignItems: "center",
    gap: space.s8,
    overflowX: "auto",
    scrollbarWidth: "none",
    "::-webkit-scrollbar": { display: "none" },
    pointerEvents: "none",
    // Fade only the edge with more content. A hard clip beside Next made a
    // complete chip look broken, while the fade says the row scrolls.
    "--reply-fade-start": {
      default: color.mask,
      ":is([data-overflow-start])": color.transparent,
    },
    "--reply-fade-end": {
      default: color.mask,
      ":is([data-overflow-end])": color.transparent,
    },
    WebkitMaskImage: FADE,
    maskImage: FADE,
  },
  chip: { pointerEvents: "auto", flexShrink: 0 },
  /** The session's next step leads the row. Its chips are the row's own
   *  flex items (the wrapper draws no box), and take clicks like the chips. */
  lead: { display: "contents", pointerEvents: "auto" },
  /** Between the next step, which acts, and the replies, which only offer. */
  divider: {
    flexShrink: 0,
    width: stroke.hairline,
    height: space.s16,
    marginInline: space.s4,
    backgroundColor: color.line,
  },
  dim: { color: color.dim },
  faint: { color: color.faint },
});

interface Props {
  suggestions: ReplySuggestion[];
  /** Deterministic zero-latency actions (copy fences, human-action URLs). */
  quickActions?: QuickAction[];
  /** Hands back the chip's full text for the composer to receive as a draft. */
  onPick: (text: string) => void;
  /** The session's next step (SessionNextStep), ahead of the replies. It
   *  decides for itself whether to draw anything, so the row stays up for it
   *  and `leadShown` says whether it did. */
  lead?: React.ReactNode;
  leadShown?: boolean;
  className?: string;
}

function CopyQuickActionPill({
  action,
  delay,
}: {
  action: Extract<QuickAction, { kind: "copy" }>;
  delay: number;
}) {
  const { copied, copy } = useCopy();
  const preview =
    action.value.length > 140 ? action.value.slice(0, 140) + "…" : action.value;
  return (
    <motion.div
      {...stylex.props(styles.chip)}
      initial={{ opacity: 0, y: 3 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: duration.base, ease, delay }}
    >
      <Tooltip label={preview} side="top" multiline>
        <FloatingPillButton
          kind="chip"
          onClick={() =>
            copy(action.value, { toast: action.label + " copied" })
          }
          aria-label={copied ? "Copied" : action.label}
        >
          <CopyCheck
            copied={copied}
            size={14}
            idle={
              <IconCopy
                size={20}
                className={stylex.props(styles.dim).className}
              />
            }
          />
          <span>{copied ? "Copied" : action.label}</span>
        </FloatingPillButton>
      </Tooltip>
    </motion.div>
  );
}

export function ReplySuggestions({
  suggestions,
  quickActions = [],
  onPick,
  lead,
  leadShown = false,
  className,
}: Props) {
  const rowRef = React.useRef<HTMLDivElement>(null);

  React.useEffect(() => {
    const row = rowRef.current;
    if (!row) return;
    const syncEdges = () => {
      const overflow = row.scrollWidth - row.clientWidth > 1;
      row.toggleAttribute(
        "data-overflow-start",
        overflow && row.scrollLeft > 1,
      );
      row.toggleAttribute(
        "data-overflow-end",
        overflow && row.scrollLeft + row.clientWidth < row.scrollWidth - 1,
      );
    };
    const observer = new ResizeObserver(syncEdges);
    observer.observe(row);
    for (const child of row.children) observer.observe(child);
    row.addEventListener("scroll", syncEdges, { passive: true });
    syncEdges();
    return () => {
      observer.disconnect();
      row.removeEventListener("scroll", syncEdges);
    };
  }, [suggestions, quickActions, leadShown]);

  const hasReplies = suggestions.length > 0 || quickActions.length > 0;
  if (!hasReplies && lead == null) return null;
  return (
    <div
      ref={rowRef}
      // The caller's placement classes land after the row's own.
      className={`${stylex.props(styles.row).className ?? ""}${
        className ? ` ${className}` : ""
      }`}
    >
      {lead != null && <span {...stylex.props(styles.lead)}>{lead}</span>}
      {leadShown && hasReplies && (
        <span aria-hidden {...stylex.props(styles.divider)} />
      )}
      {quickActions.map((action, i) =>
        action.kind === "copy" ? (
          <CopyQuickActionPill
            key={action.id}
            action={action}
            delay={i * 0.04}
          />
        ) : (
          <motion.div
            key={action.id}
            {...stylex.props(styles.chip)}
            initial={{ opacity: 0, y: 3 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: duration.base, ease, delay: i * 0.04 }}
          >
            <Tooltip label={action.url} side="top" multiline>
              <FloatingPillButton
                kind="chip"
                render={
                  <a href={action.url} target="_blank" rel="noreferrer" />
                }
                aria-label={action.label}
              >
                <span>{action.label}</span>
                <IconArrowUpRight
                  size={20}
                  className={stylex.props(styles.faint).className}
                />
              </FloatingPillButton>
            </Tooltip>
          </motion.div>
        ),
      )}
      {suggestions.map((s, i) => (
        // The animation rides a wrapper rather than the button itself: the
        // button is Base UI's tooltip trigger, which renders INTO the element
        // it is given, and a motion component there is the one case where its
        // injected props are known to get lost.
        <motion.div
          key={`${s.label}-${i}`}
          {...stylex.props(styles.chip)}
          // The row arrives seconds after the turn ends, so it fades in from
          // its own size rather than sliding: something appearing above the
          // composer while you are reading should not also move. The small
          // stagger reads as one row settling rather than four arrivals.
          initial={{ opacity: 0, y: 3 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{
            duration: duration.base,
            ease,
            delay: (quickActions.length + i) * 0.04,
          }}
        >
          <Tooltip label={s.text} side="top" multiline>
            <FloatingPillButton
              kind="chip"
              onClick={() => onPick(s.text)}
              // The label is the short form; the sentence it stands for is
              // what lands in the draft, so name it for a screen reader
              // rather than leaving that to the hover tooltip.
              aria-label={s.text}
            >
              {s.label}
            </FloatingPillButton>
          </Tooltip>
        </motion.div>
      ))}
    </div>
  );
}
