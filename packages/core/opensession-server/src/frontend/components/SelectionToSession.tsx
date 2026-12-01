import React, { useCallback, useEffect, useRef, useState } from "react";
import * as stylex from "@stylexjs/stylex";
import { getCurrentUser } from "./UserPicker";
import { Button } from "../ui/button";
import { Textarea } from "../ui/input";
import { IconMessage } from "./icons";
import { cn } from "../ui/cn";
import { SELECTABLE } from "../ui/dialog-styles";
import { popup } from "../ui/popup-styles";
import { selectionPopScale } from "../lib/transcript.stylex";
import { color, layer, space, stroke, text, weight } from "../ui/tokens.stylex";
import { noAutofill } from "../lib/composer-autofill";
import type { WSClientMessage } from "../lib/types";

interface Props {
  sessionId: string;
  /** Human label for the source, e.g. `PR #1234` — used in the delivered message. */
  label: string;
  /** WS sender; when absent the selection popover is disabled (read-only view). */
  send?: (msg: WSClientMessage) => void;
  children: React.ReactNode;
}

interface Selection {
  text: string;
  /** The popover's centre, kept inside the window. */
  x: number;
  /** Its top edge below the selection, or, when the selection sits too low
   *  for the composer to fit underneath, its bottom edge's distance from the
   *  window's foot, so it grows upward from just above the selection. */
  y: number;
  above: boolean;
}

/** Room the open composer needs under a selection before it flips above. */
const ROOM_BELOW = 220;
/** Half the popover's widest size (340px, or 90vw) plus an 8px margin. */
function clampX(x: number): number {
  const half = Math.min(170, window.innerWidth * 0.45) + 8;
  return Math.min(Math.max(x, half), window.innerWidth - half);
}

/**
 * Wraps a region of selectable text. When the user selects text inside it, a
 * floating "Send to session" popover appears; they can attach a message and send
 * the quoted selection + message to `sessionId` as a `prompt` (the server starts a
 * turn if idle, or steers/queues if the session is busy — same path as the diff
 * comment feature). Renders as `display:contents` so it doesn't disturb layout.
 */
export function SelectionToSession({
  sessionId,
  label,
  send,
  children,
}: Props) {
  const hostRef = useRef<HTMLDivElement>(null);
  const popRef = useRef<HTMLDivElement>(null);
  const [sel, setSel] = useState<Selection | null>(null);
  const [composing, setComposing] = useState(false);
  const [message, setMessage] = useState("");
  const [sent, setSent] = useState(false);

  const dismiss = useCallback(() => {
    setSel(null);
    setComposing(false);
    setMessage("");
    setSent(false);
  }, []);

  const onMouseUp = () => {
    if (!send) return;
    // Defer so the browser has finalised the selection after mouseup.
    setTimeout(() => {
      const s = window.getSelection();
      const text = s?.toString().trim() || "";
      if (!s || s.rangeCount === 0 || text.length < 2) return;
      const anchor = s.anchorNode;
      // Only act on selections inside our region (ignore the popover's own text).
      if (!anchor || !hostRef.current || !hostRef.current.contains(anchor))
        return;
      if (popRef.current && anchor && popRef.current.contains(anchor)) return;
      const rect = s.getRangeAt(0).getBoundingClientRect();
      const below = window.innerHeight - rect.bottom;
      const above = below < ROOM_BELOW && rect.top > below;
      setSel({
        text,
        x: clampX(rect.left + rect.width / 2),
        y: above ? window.innerHeight - rect.top + 6 : rect.bottom + 6,
        above,
      });
      setComposing(false);
      setMessage("");
      setSent(false);
    }, 0);
  };

  // Dismiss on outside click / Escape.
  useEffect(() => {
    if (!sel) return;
    const onDown = (e: MouseEvent) => {
      if (e.target instanceof Node && popRef.current?.contains(e.target))
        return;
      dismiss();
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") dismiss();
    };
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [sel, dismiss]);

  const doSend = () => {
    if (!send || !sel) return;
    const user = getCurrentUser();
    const quoted = sel.text
      .split("\n")
      .map((l) => `> ${l}`)
      .join("\n");
    const note = message.trim();
    const content =
      `${user} selected this text in ${label} and wants you to act on it:\n\n` +
      `${quoted}\n\n` +
      (note
        ? note
        : "(no extra message: use the selection as the instruction or context)");
    send({ type: "prompt", sessionId, user, content });
    setSent(true);
    setTimeout(dismiss, 1400);
  };

  return (
    // display:contents so wrapping a region doesn't disturb its layout.
    <div ref={hostRef} {...stylex.props(styles.host)} onMouseUp={onMouseUp}>
      {children}
      {sel && send && (
        <div
          ref={popRef}
          // The menus' surface, so a selection's popover reads as one of them.
          {...stylex.props(popup.surface, styles.pop)}
          style={
            sel.above
              ? { left: sel.x, bottom: sel.y }
              : { left: sel.x, top: sel.y }
          }
          onMouseDown={(e) => e.stopPropagation()}
        >
          {sent ? (
            <div {...stylex.props(styles.sent)}>Sent to session ✓</div>
          ) : composing ? (
            <div {...stylex.props(styles.compose)}>
              <div
                // The quote stays selectable (base.css opts it back in).
                className={cn(SELECTABLE, stylex.props(styles.quote).className)}
              >
                {sel.text}
              </div>
              <Textarea
                autoFocus
                {...noAutofill}
                rows={2}
                placeholder="Message to the session (optional)… ⌘↵ to send"
                value={message}
                onChange={(e) => setMessage(e.target.value)}
                onKeyDown={(e) => {
                  if ((e.metaKey || e.ctrlKey) && e.key === "Enter") {
                    e.preventDefault();
                    doSend();
                  }
                }}
              />
              <div {...stylex.props(styles.actions)}>
                <Button variant="ghost" size="sm" onClick={dismiss}>
                  Cancel
                </Button>
                <Button variant="primary" size="sm" onClick={doSend}>
                  Send to session
                </Button>
              </div>
            </div>
          ) : (
            <div {...stylex.props(styles.offer)}>
              <Button
                variant="ghost"
                size="md"
                icon={<IconMessage size={20} />}
                onClick={() => setComposing(true)}
              >
                Send to session
              </Button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

const styles = stylex.create({
  host: { display: "contents" },
  pop: {
    position: "fixed",
    zIndex: layer.inlineFloat,
    maxWidth: selectionPopScale.maxWidth,
    minWidth: 0,
    translate: "-50% 0",
    fontFamily: "var(--sans)",
  },
  sent: {
    paddingInline: space.s14,
    paddingBlock: space.s8,
    fontSize: text.label,
    whiteSpace: "nowrap",
    color: color.accentInk,
  },
  compose: {
    display: "flex",
    flexDirection: "column",
    gap: space.s8,
    padding: space.s10,
  },
  quote: {
    maxHeight: selectionPopScale.quoteMax,
    overflowY: "auto",
    borderLeftStyle: "solid",
    borderLeftWidth: stroke.double,
    borderLeftColor: color.lineStrong,
    paddingLeft: space.s8,
    fontSize: text.label,
    fontWeight: weight.regular,
    overflowWrap: "break-word",
    whiteSpace: "pre-wrap",
    color: color.faint,
  },
  actions: { display: "flex", justifyContent: "flex-end", gap: space.s8 },
  offer: { padding: space.s4 },
});
