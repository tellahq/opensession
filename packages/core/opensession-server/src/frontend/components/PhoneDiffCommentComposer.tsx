import { useEffect, useRef, useState } from "react";
import { MD, markdownStyles } from "../lib/markdown-classes";
import * as stylex from "@stylexjs/stylex";
import type { FileDiffMetadata } from "@pierre/diffs";
import type {
  CommentDraftTextStore,
  DiffCommentDraft,
} from "../hooks/usePendingComments";
import { diffCommentContext } from "../lib/diff-comment-context";
import { trackKeyboardInset } from "../lib/keyboard-inset";
import { noAutofill } from "../lib/composer-autofill";
import { renderPrCommentMarkdown } from "../lib/markdown";
import { errorMessage } from "../lib/error-message";
import { Button } from "../ui/button";
import { cn } from "../ui/cn";
import { Modal } from "../ui/modal";
import { Textarea } from "../ui/input";
import { InlineAlert } from "../ui/state";
import { Segmented, SegmentedOption } from "../ui/segmented";
import { useConfirm } from "../ui/confirm";
import { IconX } from "./icons";
import { phoneEditor } from "../lib/review.stylex";
import {
  color,
  controlHeight,
  media,
  radius,
  space,
  text,
  weight,
} from "../ui/tokens.stylex";

export function PhoneDiffCommentComposer({
  draft,
  file,
  textStore,
  placeholder,
  submitLabel,
  disabled,
  disabledHint,
  repo,
  onCancel,
  onSubmit,
}: {
  draft: DiffCommentDraft;
  file: FileDiffMetadata;
  textStore: CommentDraftTextStore;
  placeholder: string;
  submitLabel: string;
  disabled?: boolean;
  disabledHint?: string;
  repo?: string;
  onCancel: () => void;
  onSubmit: (body: string) => Promise<void>;
}) {
  const [text, setText] = useState(() => textStore.read());
  const [mode, setMode] = useState("write");
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirm, confirmation] = useConfirm();
  const input = useRef<HTMLTextAreaElement>(null);
  useEffect(() => trackKeyboardInset(), []);
  const dismiss = () => {
    if (sending) return;
    if (!text.trim()) return onCancel();
    confirm({
      title: "Discard comment?",
      description: "Your unsaved comment will be lost.",
      confirmLabel: "Discard",
      cancelLabel: "Keep writing",
      destructive: true,
      onConfirm: onCancel,
    });
  };
  const submit = async () => {
    if (disabled || sending || !text.trim()) return;
    setSending(true);
    setError(null);
    try {
      await onSubmit(text.trim());
    } catch (error) {
      setError(errorMessage(error, "Failed to submit"));
      setSending(false);
    }
  };
  const start = Math.min(draft.range.start, draft.range.end);
  const end = Math.max(draft.range.start, draft.range.end);
  return (
    <Modal.Root
      open
      onOpenChange={(open) => {
        if (!open) dismiss();
      }}
    >
      <Modal.Content
        variant="palette"
        width="full"
        initialFocus={input}
        viewportXstyle={styles.viewport}
        xstyle={styles.editor}
      >
        <div {...stylex.props(styles.head)}>
          <Modal.Title className={stylex.props(styles.title).className}>
            Comment
          </Modal.Title>
          <Button
            variant="quiet"
            aria-label="Close comment"
            icon={<IconX size={20} />}
            onClick={dismiss}
            disabled={sending}
          />
        </div>
        <div {...stylex.props(styles.context)}>
          <p {...stylex.props(styles.target)}>
            {draft.path} ·{" "}
            {start === end ? `line ${start}` : `lines ${start}–${end}`}
            {draft.range.side === "deletions" ? " (removed)" : ""}
          </p>
          <pre {...stylex.props(styles.code)} aria-label="Selected code">
            {diffCommentContext(file, draft.range).map((line) => (
              <div key={line.number}>
                <span {...stylex.props(styles.number)}>{line.number}</span>
                {line.text}
              </div>
            ))}
          </pre>
        </div>
        <div {...stylex.props(styles.body)}>
          <Segmented
            label="Comment mode"
            value={mode}
            onValueChange={setMode}
            xstyle={styles.modes}
          >
            <SegmentedOption value="write" xstyle={styles.mode}>
              Write
            </SegmentedOption>
            <SegmentedOption value="preview" xstyle={styles.mode}>
              Preview
            </SegmentedOption>
          </Segmented>
          {disabled ? (
            <p {...stylex.props(styles.hint)}>
              {disabledHint || "Unavailable right now"}
            </p>
          ) : mode === "write" ? (
            <Textarea
              ref={input}
              {...noAutofill}
              aria-label="Comment"
              placeholder={placeholder}
              value={text}
              disabled={sending}
              xstyle={styles.field}
              onChange={(event) => {
                setText(event.target.value);
                textStore.write(event.target.value);
              }}
              onKeyDown={(event) => {
                if ((event.metaKey || event.ctrlKey) && event.key === "Enter") {
                  event.preventDefault();
                  void submit();
                }
              }}
            />
          ) : (
            <div
              className={cn(
                "markdown",
                stylex.props(markdownStyles.root, styles.preview).className,
              )}
              dangerouslySetInnerHTML={{
                __html: text.trim()
                  ? renderPrCommentMarkdown(text, { repo })
                  : `<p class="${MD.p}">Nothing to preview</p>`,
              }}
            />
          )}
          {error && <InlineAlert appearance="plain">{error}</InlineAlert>}
        </div>
        <div {...stylex.props(styles.foot)}>
          <Button
            variant="primary"
            disabled={disabled || sending || !text.trim()}
            onClick={() => void submit()}
          >
            {sending ? "Sending…" : submitLabel}
          </Button>
        </div>
      </Modal.Content>
      {confirmation}
    </Modal.Root>
  );
}

const styles = stylex.create({
  /** A full touch target, taller than the option's own phone height. */
  mode: { minHeight: controlHeight.touch },
  // Full screen: the viewport clears the notch and the soft keyboard instead
  // of padding its popup, and the editor fills it edge to edge.
  viewport: {
    alignItems: "stretch",
    paddingInline: 0,
    paddingTop: phoneEditor.safeTop,
    paddingBottom: phoneEditor.keyboard,
  },
  editor: {
    height: "100%",
    minHeight: 0,
    borderRadius: 0,
    backgroundColor: color.page,
    paddingBottom: phoneEditor.safeBottom,
  },
  head: {
    display: "flex",
    flexShrink: 0,
    alignItems: "center",
    justifyContent: "space-between",
    gap: space.s8,
    paddingInline: space.s16,
    paddingBlock: space.s8,
  },
  title: { fontSize: text.body, fontWeight: weight.strong },
  context: {
    minHeight: 0,
    flexShrink: 1,
    overflowY: "auto",
    paddingInline: space.s16,
    paddingBottom: space.s12,
    maxHeight: phoneEditor.contextMax,
  },
  target: {
    marginBottom: space.s8,
    wordBreak: "break-all",
    fontSize: text.label,
    color: color.dim,
  },
  code: {
    overflowX: "auto",
    borderRadius: radius.md,
    backgroundColor: color.panel,
    padding: space.s8,
    fontSize: text.meta,
    fontWeight: weight.regular,
    color: color.fg,
  },
  number: { marginRight: space.s12, userSelect: "none", color: color.faint },
  body: {
    display: "flex",
    minHeight: 0,
    flex: 1,
    flexDirection: "column",
    gap: space.s8,
    paddingInline: space.s16,
  },
  modes: { flexShrink: 0, alignSelf: "flex-start" },
  hint: { fontSize: text.label, color: color.dim },
  field: { minHeight: controlHeight.touch, flex: 1, resize: "none" },
  preview: {
    minHeight: 0,
    flex: 1,
    overflowY: "auto",
    fontSize: text.body,
    color: color.fg,
  },
  foot: {
    display: "flex",
    flexShrink: 0,
    justifyContent: "flex-end",
    paddingInline: space.s16,
    paddingBlock: space.s12,
  },
});
