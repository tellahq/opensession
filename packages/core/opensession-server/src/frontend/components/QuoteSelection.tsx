import React, {
  useCallback,
  useEffect,
  useEffectEvent,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { createPortal } from "react-dom";
import { motion } from "motion/react";
import * as stylex from "@stylexjs/stylex";
import { newQuote, type Quote } from "../lib/quotes";
import {
  followSelection,
  placeQuoteOffer,
  selectedPassage,
  type OfferRect,
  type OfferPlacement,
} from "../lib/quote-offer";
import { Button } from "../ui/button";
import { useIsPhone } from "../hooks/useIsPhone";
import { duration, ease } from "../ui/motion";
import {
  color,
  layer,
  media,
  radius,
  shadow,
  space,
} from "../ui/tokens.stylex";
import { matchesShortcut } from "../lib/shortcuts";
import { IconBrowserTab, IconCursor, IconMessage } from "./icons";

interface Props {
  /** The region whose text can be quoted: the transcript scroller. */
  containerRef: React.RefObject<HTMLElement | null>;
  /** The one passage currently riding along with the next message. */
  quote: Quote | null;
  /** Attaches a passage as context: only ever from the pill. */
  onQuote: (quote: Quote) => void;
  /** Opens a sibling chat with the passage already quoted. */
  onStartNewChat: (quote: Quote) => void;
  /** Clears the current context and native selection. */
  onClear: () => void;
  /** Focuses the composer: after a passage is added, and when typing or
   *  pasting outside the composer indicates input intent. */
  onInputIntent?: () => HTMLTextAreaElement | null;
  /** Read-only viewers (no composer to carry the quote into) pass true.
   *  They can still comment when `onComment` is set. */
  disabled?: boolean;
  /** Starts an inline comment thread on the selected passage. Returns false
   *  when the passage can't take one (it spans two messages). */
  onComment?: (range: Range) => boolean;
}

/** Registry name for the staged passage's own highlight. See base.css. */
const QUOTE_HIGHLIGHT = "quote";

/** The offered passage: what it says, and the two line boxes it hangs off. */
interface Offer {
  text: string;
  first: OfferRect;
  last: OfferRect;
}

/** First and last line box of a selection. `null` for a range that paints
 *  nothing, which is what a selection collapsed by a re-render looks like. */
function lineBoxes(range: Range): { first: OfferRect; last: OfferRect } | null {
  const rects = Array.from(range.getClientRects()).filter(
    (rect) => rect.width > 0 || rect.height > 0,
  );
  if (rects.length === 0) return null;
  return { first: rects[0]!, last: rects[rects.length - 1]! };
}

/**
 * Transcript context, on request: releasing a selection floats an "Add to
 * chat" pill above it, and pressing that pill, nothing else, stages the
 * passage for the next message. Selecting to copy, or to re-read a line, costs
 * nothing; the composer only changes shape when someone asked it to.
 *
 * Attaching takes the native selection away and paints the passage with our
 * own Custom Highlight instead. That is both what keeps ONE band under the
 * words (the two selections stack otherwise, our accent under the browser's
 * grey inactive one) and what survives the click into the composer, which
 * collapses the real selection.
 */
export function QuoteSelection({
  containerRef,
  quote,
  onQuote,
  onStartNewChat,
  onClear,
  onInputIntent,
  disabled,
  onComment,
}: Props) {
  // Quoting needs a composer; commenting does not.
  const quoting = !disabled;
  const inert = disabled && !onComment;
  const stagedRef = useRef<Range | null>(null);
  const offerRangeRef = useRef<Range | null>(null);
  const actionsRef = useRef<HTMLDivElement>(null);
  const isPhone = useIsPhone();
  const [offer, setOffer] = useState<Offer | null>(null);
  const [placement, setPlacement] = useState<OfferPlacement | null>(null);

  const clear = useCallback(() => {
    window.getSelection()?.removeAllRanges();
    stagedRef.current = null;
    onClear();
  }, [onClear]);

  /** The live selection, when it is a passage of the transcript. */
  const readSelection = useCallback((): {
    range: Range;
    offer: Offer;
  } | null => {
    const container = containerRef.current;
    if (!container) return null;
    const passage = selectedPassage(window.getSelection(), (node: Node) =>
      container.contains(node),
    );
    const boxes = passage && lineBoxes(passage.range);
    if (!passage || !boxes) return null;
    return { range: passage.range, offer: { text: passage.text, ...boxes } };
  }, [containerRef]);

  const offerSelection = useCallback(
    (selected: { range: Range; offer: Offer }) => {
      offerRangeRef.current = selected.range;
      setOffer(selected.offer);
    },
    [],
  );

  // The pill mounts only while an offer is open, so its ref is where it starts
  // following the selection: what it adds is what is selected now, not what
  // was selected when it appeared, since touch selection handles move without
  // a touchend.
  const attachActions = useCallback(
    (node: HTMLDivElement | null) => {
      actionsRef.current = node;
      if (!node) return;
      const stop = followSelection(document, readSelection, offerSelection);
      return () => {
        stop();
        actionsRef.current = null;
      };
    },
    [readSelection, offerSelection],
  );

  const capture = useCallback(() => {
    if (!containerRef.current || inert) return;
    const selection = window.getSelection();
    if (
      !selection ||
      selection.isCollapsed ||
      selection.toString().trim().length < 2
    ) {
      setOffer(null);
      return;
    }
    const selected = readSelection();
    if (selected) offerSelection(selected);
  }, [containerRef, inert, readSelection, offerSelection]);

  const add = () => {
    const range = offerRangeRef.current;
    if (!range || !offer) return;
    stagedRef.current = range;
    onQuote(newQuote(offer.text));
    window.getSelection()?.removeAllRanges();
    setOffer(null);
    onInputIntent?.();
  };

  const comment = () => {
    const range = offerRangeRef.current;
    if (!range || !onComment) return;
    if (!onComment(range.cloneRange())) return;
    window.getSelection()?.removeAllRanges();
    setOffer(null);
  };

  const startNewChat = () => {
    if (!offer) return;
    window.getSelection()?.removeAllRanges();
    setOffer(null);
    onStartNewChat(newQuote(offer.text));
  };

  useEffect(() => {
    if (inert) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const settle = (event: Event) => {
      if (event instanceof MouseEvent || event instanceof TouchEvent) {
        if (event instanceof MouseEvent && event.button !== 0) return;
        const container = containerRef.current;
        const target = event.target;
        if (
          !container ||
          !(target instanceof Node) ||
          !container.contains(target)
        )
          return;
        if (event instanceof MouseEvent) {
          capture();
          return;
        }
      }
      if (event instanceof KeyboardEvent && event.key !== "Shift") return;
      clearTimeout(timer);
      timer = setTimeout(capture, event.type === "touchend" ? 250 : 0);
    };
    document.addEventListener("mouseup", settle);
    document.addEventListener("touchend", settle);
    document.addEventListener("keyup", settle);
    return () => {
      document.removeEventListener("mouseup", settle);
      document.removeEventListener("touchend", settle);
      document.removeEventListener("keyup", settle);
      clearTimeout(timer);
    };
  }, [capture, containerRef, inert]);

  // Measured, not guessed: the pill's width decides whether it fits beside a
  // passage that ends near the right edge, and its own label is what sets
  // that width. A layout effect lands the position before the browser paints.
  useLayoutEffect(() => {
    const actions = actionsRef.current;
    if (!offer || !actions) {
      setPlacement(null);
      return;
    }
    setPlacement(
      placeQuoteOffer(
        offer.first,
        offer.last,
        { width: actions.offsetWidth, height: actions.offsetHeight },
        { width: window.innerWidth, height: window.innerHeight },
      ),
    );
  }, [offer]);

  // The pill points at words, so it follows them: scrolling the transcript
  // moves it, and scrolling the passage out of the transcript withdraws the
  // offer rather than leaving a pill pointing at a header.
  const offered = offer !== null;
  useEffect(() => {
    if (!offered) return;
    const follow = () => {
      const range = offerRangeRef.current;
      const container = containerRef.current;
      const boxes = range ? lineBoxes(range) : null;
      if (!boxes || !container) return setOffer(null);
      const bounds = container.getBoundingClientRect();
      if (boxes.last.bottom < bounds.top || boxes.first.top > bounds.bottom)
        return setOffer(null);
      setOffer((current) => (current ? { ...current, ...boxes } : current));
    };
    document.addEventListener("scroll", follow, true);
    window.addEventListener("resize", follow);
    return () => {
      document.removeEventListener("scroll", follow, true);
      window.removeEventListener("resize", follow);
    };
  }, [offered, containerRef]);

  // The comment shortcut acts on the offered passage, like the pill's button.
  const commentFromKey = useEffectEvent(() => comment());
  useEffect(() => {
    if (!offered || !onComment) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (!matchesShortcut(event, "transcript-comment")) return;
      event.preventDefault();
      commentFromKey();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [offered, onComment]);

  // Any press that isn't on the pill withdraws the offer: it is either the
  // start of a new selection (which offers itself on release) or a decision
  // not to take this one. Escape says the same thing from the keyboard.
  useEffect(() => {
    if (!offered) return;
    const onDown = (event: MouseEvent) => {
      const target = event.target;
      if (target instanceof Node && actionsRef.current?.contains(target))
        return;
      setOffer(null);
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOffer(null);
    };
    document.addEventListener("mousedown", onDown, true);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("mousedown", onDown, true);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [offered]);

  // Mark the staged passage independently of focus and of the native
  // selection, both of which the next click takes away. Browsers without the
  // Custom Highlight API simply lose the mark once you click; the chip in the
  // composer still says what is attached.
  useEffect(() => {
    const highlights = CSS.highlights;
    if (!highlights || typeof Highlight === "undefined") return;
    const range = stagedRef.current;
    if (!quote || !range) {
      highlights.delete(QUOTE_HIGHLIGHT);
      return;
    }
    highlights.set(QUOTE_HIGHLIGHT, new Highlight(range));
    return () => {
      highlights.delete(QUOTE_HIGHLIGHT);
    };
  }, [quote]);

  useEffect(() => {
    if (!quote) stagedRef.current = null;
  }, [quote]);

  useEffect(() => {
    if (!quote) return;
    const isTextEditor = (target: EventTarget | null) =>
      target instanceof HTMLInputElement ||
      target instanceof HTMLTextAreaElement ||
      (target instanceof HTMLElement && target.isContentEditable);
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.defaultPrevented) return;
      if (event.key === "Escape") return clear();
      const target = event.target;
      if (isTextEditor(target)) return;
      const container = containerRef.current;
      if (
        target instanceof Node &&
        target !== document.body &&
        target !== document.documentElement &&
        !container?.contains(target)
      )
        return;
      if (
        target instanceof Element &&
        target.closest(
          "button, a, select, [role='button'], [role='link'], [role='menuitem'], [role='option']",
        )
      )
        return;
      const modifier = event.metaKey || event.ctrlKey;
      if (event.key === "Enter") {
        const textarea = onInputIntent?.();
        if (!textarea) return;
        event.preventDefault();
        textarea.dispatchEvent(
          new KeyboardEvent("keydown", {
            bubbles: true,
            cancelable: true,
            key: event.key,
            code: event.code,
            metaKey: event.metaKey,
            ctrlKey: event.ctrlKey,
            shiftKey: event.shiftKey,
          }),
        );
        return;
      }
      const startsInput =
        (!modifier && !event.altKey && event.key.length === 1) ||
        (modifier && !event.altKey && event.key.toLowerCase() === "v") ||
        (!modifier &&
          !event.altKey &&
          event.shiftKey &&
          event.key === "Insert");
      if (startsInput) onInputIntent?.();
    };
    const onPaste = (event: ClipboardEvent) => {
      if (event.defaultPrevented || isTextEditor(event.target)) return;
      const text = event.clipboardData?.getData("text/plain") ?? "";
      if (!text) return;
      const textarea = onInputIntent?.();
      if (!textarea) return;
      event.preventDefault();
      if (document.execCommand("insertText", false, text)) return;
      textarea.setRangeText(
        text,
        textarea.selectionStart,
        textarea.selectionEnd,
        "end",
      );
      textarea.dispatchEvent(
        new InputEvent("input", {
          bubbles: true,
          data: text,
          inputType: "insertFromPaste",
        }),
      );
    };
    document.addEventListener("keydown", onKeyDown);
    document.addEventListener("paste", onPaste);
    return () => {
      document.removeEventListener("keydown", onKeyDown);
      document.removeEventListener("paste", onPaste);
    };
  }, [quote, clear, containerRef, onInputIntent]);

  // Three labelled actions with their glyphs run past a 390px screen, so a
  // phone keeps the words and drops the glyphs.
  const glyphs = !isPhone;
  if (!offer) return null;

  return createPortal(
    <motion.div
      ref={attachActions}
      role="group"
      aria-label="Selected text actions"
      initial={{ opacity: 0, scale: 0.96 }}
      animate={{ opacity: 1, scale: 1 }}
      transition={{ type: "tween", duration: duration.micro, ease }}
      // One frame before the measurement lands. Hidden rather than
      // unmounted: the pill has to be in the DOM to be measured.
      className={
        stylex.props(styles.pill, !placement && styles.unplaced).className
      }
      style={{
        left: placement?.left ?? 0,
        top: placement?.top ?? 0,
      }}
      // The press must not collapse the selection it is about to attach:
      // the passage stays visibly selected right up to the click.
      onMouseDown={(event) => event.preventDefault()}
    >
      {quoting && (
        <Button
          variant="ghost"
          size="md"
          icon={glyphs ? <IconCursor size={20} /> : undefined}
          onClick={add}
        >
          Add to chat
        </Button>
      )}
      {onComment && (
        <Button
          variant="ghost"
          size="md"
          icon={glyphs ? <IconMessage size={20} /> : undefined}
          onClick={comment}
        >
          Comment
        </Button>
      )}
      {quoting && (
        <Button
          variant="ghost"
          size="md"
          icon={glyphs ? <IconBrowserTab size={20} /> : undefined}
          onClick={startNewChat}
        >
          Start new chat
        </Button>
      )}
    </motion.div>,
    document.body,
  );
}

const styles = stylex.create({
  pill: {
    position: "fixed",
    zIndex: layer.inlineFloat,
    display: "inline-flex",
    alignItems: "center",
    gap: space.s2,
    whiteSpace: "nowrap",
    borderRadius: radius.pill,
    backgroundColor: color.popup,
    padding: space.s2,
    "--smooth-ring-color": color.floatingRing,
    boxShadow: shadow.ringSm,
    // Windows High Contrast strips the shadow, the ring with it.
    outline: { default: null, [media.forcedColors]: shadow.ringForced },
    outlineOffset: {
      default: null,
      [media.forcedColors]: shadow.ringForcedOffset,
    },
  },
  unplaced: { visibility: "hidden" },
});
