import * as stylex from "@stylexjs/stylex";
import { useEffect, useState, type RefObject } from "react";
import { AnimatePresence, motion } from "motion/react";
import type { TranscriptEntry } from "../lib/types";
import { floatingPill } from "../ui/floating-pill";
import { duration, ease } from "../ui/motion";
import {
  pickStickyPromptId,
  summarizeUserPrompt,
  type MeasuredUserPrompt,
} from "../lib/sticky-active-prompt";
import { geometry, layer, media, space } from "../ui/tokens.stylex";
import { transcript, viewerMedia } from "../lib/viewer.stylex";

const styles = stylex.create({
  /** The scroller's own side padding (and the rail gutter), so the column
   *  inside matches the transcript's. Not on a phone. */
  lane: {
    pointerEvents: "none",
    position: "absolute",
    insetInline: 0,
    top: space.s8,
    zIndex: layer.float,
    display: { default: null, [media.phone]: "none" },
    paddingInline: {
      default: space.s20,
      [viewerMedia.railGutter]: transcript.railGutter,
    },
  },
  /** The reading column, stepped with the summary card like the rows. */
  column: {
    marginInline: "auto",
    display: "flex",
    width: "100%",
    maxWidth: geometry.sessionColumn,
    justifyContent: "flex-end",
    translate: {
      default: null,
      [media.desktop]: `${transcript.summaryStep} 0`,
    },
  },
  live: { pointerEvents: "auto" },
  text: {
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
  },
});

interface StickyActivePromptProps {
  readonly containerRef: RefObject<HTMLDivElement | null>;
  readonly entries: readonly TranscriptEntry[];
  readonly sessionId: string;
}

/**
 * The prompt a long turn answers, pinned at the top of the transcript once its
 * bubble has scrolled away. It sits where that bubble sat (right edge of the
 * reading column) in the same wash, and a click scrolls back to it.
 */
export function StickyActivePrompt({
  containerRef,
  entries,
  sessionId,
}: StickyActivePromptProps) {
  const [activeId, setActiveId] = useState<string | null>(null);

  const promptById = new Map<string, string>();
  for (const entry of entries) {
    if (entry.type !== "user" || !entry.id) continue;
    const text = summarizeUserPrompt(entry.content || "");
    if (text) promptById.set(entry.id, text);
  }

  useEffect(() => {
    setActiveId(null);
  }, [sessionId]);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    let raf = 0;

    const measure = () => {
      raf = 0;
      const containerRect = el.getBoundingClientRect();
      const nodes = el.querySelectorAll<HTMLElement>(".msg-user[data-eid]");
      const prompts: MeasuredUserPrompt[] = [];
      for (const node of Array.from(nodes)) {
        const id = node.dataset.eid;
        if (!id) continue;
        const rect = node.getBoundingClientRect();
        prompts.push({ id, top: rect.top, bottom: rect.bottom });
      }
      const nextId = pickStickyPromptId({
        scrollTop: el.scrollTop,
        containerTop: containerRect.top,
        containerBottom: containerRect.bottom,
        prompts,
      });
      setActiveId((prev) => (prev === nextId ? prev : nextId));
    };

    const schedule = () => {
      if (raf) return;
      raf = requestAnimationFrame(measure);
    };

    schedule();
    el.addEventListener("scroll", schedule, { passive: true });
    window.addEventListener("resize", schedule, { passive: true });
    return () => {
      if (raf) cancelAnimationFrame(raf);
      el.removeEventListener("scroll", schedule);
      window.removeEventListener("resize", schedule);
    };
  }, [containerRef, entries.length, sessionId]);

  const text = activeId ? promptById.get(activeId) : undefined;

  const jumpToPrompt = () => {
    const el = containerRef.current;
    if (!el || !activeId) return;
    const target = el.querySelector<HTMLElement>(
      `.msg-user[data-eid="${CSS.escape(activeId)}"]`,
    );
    target?.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  // Laid out like a transcript row (the scroller's side padding, the reading
  // column, the summary card's step) so the pill lands on the bubble's edge.
  return (
    <div {...stylex.props(styles.lane)}>
      <div {...stylex.props(styles.column)}>
        <AnimatePresence initial={false}>
          {activeId && text ? (
            <motion.button
              key="sticky-prompt"
              type="button"
              onClick={jumpToPrompt}
              title={text}
              aria-label={`Back to your message: ${text}`}
              {...stylex.props(
                floatingPill.prompt,
                floatingPill.pressable,
                styles.live,
              )}
              initial={{ opacity: 0, y: -4 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -4 }}
              transition={{ type: "tween", duration: duration.micro, ease }}
            >
              <span {...stylex.props(styles.text)}>{text}</span>
            </motion.button>
          ) : null}
        </AnimatePresence>
      </div>
    </div>
  );
}
