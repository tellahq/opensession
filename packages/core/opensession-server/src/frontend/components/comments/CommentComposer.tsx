import React, { useEffect, useRef, useState } from "react";
import * as stylex from "@stylexjs/stylex";
import type { FileMention } from "../../lib/api";
import { AGENT_NAME } from "../../lib/brand";
import { noAutofill } from "../../lib/composer-autofill";
import { isTouchPrimary } from "../../lib/platform";
import { Button } from "../../ui/button";
import { Textarea } from "../../ui/input";
import { SendButton } from "../../ui/send-button";
import { Tooltip } from "../../ui/tooltip";
import { useFileMentions } from "../useFileMentions";
import { reviewSize } from "../../lib/review.stylex";
import {
  color,
  corner,
  motion,
  radius,
  shadow,
  space,
  stroke,
} from "../../ui/tokens.stylex";

/** The agent as an "@" row: tagging it asks for an answer in the thread. */
const agentRow: FileMention = {
  display: AGENT_NAME,
  insert: "agent",
  kind: "person",
  sub: "Answers in this thread",
};

function agentRows(query: string): Promise<FileMention[]> {
  const q = query.trim().toLowerCase();
  const matches =
    !q || "agent".startsWith(q) || AGENT_NAME.toLowerCase().startsWith(q);
  return Promise.resolve(matches ? [agentRow] : []);
}

const noFiles = () => Promise.resolve<FileMention[]>([]);

/**
 * The text box under a thread, and the one that starts a thread. "@" opens
 * the same people picker the session composer uses, with the agent first.
 * Enter sends on a desktop keyboard (Shift+Enter for a new line); a touch
 * keyboard has no Shift+Enter habit, so there the button sends.
 */
export function CommentComposer({
  placeholder,
  submitLabel,
  autoFocus,
  onSubmit,
  onCancel,
  compact,
}: {
  placeholder: string;
  submitLabel: string;
  autoFocus?: boolean;
  /** Resolve true to clear the box; false keeps the text for a retry. */
  onSubmit: (text: string) => Promise<boolean>;
  onCancel?: () => void;
  /** Collapsed to one line until focused or filled (the reply box). */
  compact?: boolean;
}) {
  const [value, setValue] = useState("");
  const [busy, setBusy] = useState(false);
  const [focused, setFocused] = useState(false);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const {
    setInputWrap,
    popup: mentionPopup,
    inputProps: mentionInputProps,
    sync: syncMentions,
    handleKeyDown: handleMentionKeyDown,
    close: closeMentions,
  } = useFileMentions({
    value,
    onChange: (next) => setValue(next),
    textareaRef,
    mentionFetch: noFiles,
    paletteFetch: agentRows,
  });

  useEffect(() => {
    if (autoFocus) textareaRef.current?.focus({ preventScroll: true });
  }, [autoFocus]);

  // Grow with the text, up to the cap in the class list.
  useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = "";
    el.style.height = `${el.scrollHeight}px`;
    // Scroll only once the text outgrows the cap (max-h-48).
    el.style.overflowY = el.scrollHeight > 192 ? "auto" : "hidden";
  }, [value]);

  async function submit() {
    const text = value.trim();
    if (!text || busy) return;
    setBusy(true);
    const ok = await onSubmit(text).finally(() => setBusy(false));
    if (ok) setValue("");
  }

  const expanded = !compact || focused || value.length > 0;

  return (
    // One card, like the session composer: the draft on top and, once it is
    // in use, Cancel and a send disc inside the same edge. Focus deepens the
    // hairline rather than ringing it in the accent.
    <div
      ref={setInputWrap}
      {...stylex.props(styles.card, expanded ? styles.open : styles.closed)}
    >
      <Textarea
        appearance="bare"
        ref={textareaRef}
        value={value}
        rows={1}
        disabled={busy}
        placeholder={placeholder}
        aria-label={placeholder}
        {...noAutofill}
        {...mentionInputProps}
        onChange={(e) => setValue(e.target.value)}
        onFocus={() => setFocused(true)}
        onBlur={() => {
          setFocused(false);
          closeMentions();
        }}
        onKeyUp={syncMentions}
        onClick={syncMentions}
        onKeyDown={(e) => {
          if (handleMentionKeyDown(e)) return;
          if (e.key === "Escape" && onCancel) {
            e.preventDefault();
            e.stopPropagation();
            onCancel();
            return;
          }
          if (
            e.key === "Enter" &&
            !e.shiftKey &&
            !e.nativeEvent.isComposing &&
            (e.metaKey || e.ctrlKey || !isTouchPrimary)
          ) {
            e.preventDefault();
            void submit();
          }
        }}
        xstyle={styles.draft}
      />
      {mentionPopup}
      {expanded && (
        <div {...stylex.props(styles.actions)}>
          {onCancel && (
            <Button
              size="sm"
              variant="ghost"
              onClick={onCancel}
              disabled={busy}
            >
              Cancel
            </Button>
          )}
          <Tooltip label={submitLabel}>
            {/* The session composer's send disc, so a comment commits the
                way a message does. */}
            <SendButton
              aria-label={submitLabel}
              // Keep focus in the box: a press that blurs it would collapse a
              // compact reply box before the click lands.
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => void submit()}
              disabled={busy || !value.trim()}
            />
          </Tooltip>
        </div>
      )}
    </div>
  );
}

const styles = stylex.create({
  card: {
    position: "relative",
    display: "flex",
    flexDirection: "column",
    borderRadius: radius.card,
    ["cornerShape"]: corner.squircle,
    borderStyle: "solid",
    borderWidth: stroke.hairline,
    borderColor: { default: color.line, ":focus-within": color.lineStrong },
    backgroundColor: color.page,
    boxShadow: shadow.sm,
    transitionProperty: "border-color",
    transitionTimingFunction: motion.ease,
    transitionDuration: motion.micro,
    paddingInline: space.s12,
  },
  open: { paddingTop: space.s10, paddingBottom: space.s8 },
  closed: { paddingBlock: space.s6 },
  draft: {
    maxHeight: reviewSize.commentDraftMax,
    minHeight: space.s24,
    overflow: "hidden",
  },
  actions: {
    marginTop: space.s8,
    display: "flex",
    alignItems: "center",
    justifyContent: "flex-end",
    gap: space.s6,
  },
});
