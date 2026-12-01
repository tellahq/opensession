import * as stylex from "@stylexjs/stylex";
import { useRef, useState } from "react";
import { Button } from "../ui/button";
import { Input } from "../ui/input";
import { Modal } from "../ui/modal";
import { media } from "../ui/tokens.stylex";

const styles = stylex.create({
  form: { display: "contents" },
  /** Phone footers split the row between the two actions. */
  action: { flex: { default: null, [media.phone]: 1 } },
});

/**
 * The phone's rename editor. On desktop a rename edits the title in place,
 * but the phone hides that title row (the centered bar title replaces it),
 * so the same draft opens here instead. `draft === null` means closed, the
 * same contract as the inline editor, so callers share one piece of state.
 */
export function RenameDialog({
  title,
  draft,
  placeholder,
  allowEmpty = false,
  submitLabel = "Rename",
  onDraftChange,
  onCommit,
  onCancel,
}: {
  title: string;
  draft: string | null;
  /** Shown in an empty field, e.g. what a blank name falls back to. */
  placeholder?: string;
  /** Allow saving a blank name, for names that fall back to a default. */
  allowEmpty?: boolean;
  /** The confirm button, when the dialog names something new. */
  submitLabel?: string;
  onDraftChange: (value: string) => void;
  onCommit: () => void;
  onCancel: () => void;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  // Keep the last text through the exit fade instead of blanking the field.
  const [shown, setShown] = useState(draft ?? "");
  if (draft !== null && draft !== shown) setShown(draft);
  return (
    <Modal.Root
      open={draft !== null}
      onOpenChange={(open) => {
        if (!open) onCancel();
      }}
    >
      <Modal.Content width="sm" initialFocus={inputRef}>
        <Modal.Header title={title} />
        <form
          {...stylex.props(styles.form)}
          onSubmit={(event) => {
            event.preventDefault();
            onCommit();
          }}
        >
          <Input
            ref={inputRef}
            size="lg"
            value={shown}
            aria-label="Name"
            placeholder={placeholder}
            enterKeyHint="done"
            onChange={(event) => onDraftChange(event.target.value)}
            onFocus={(event) => event.target.select()}
          />
          <Modal.Footer>
            <Button
              type="button"
              size="lg"
              variant="soft"
              xstyle={styles.action}
              onClick={onCancel}
            >
              Cancel
            </Button>
            <Button
              type="submit"
              size="lg"
              variant="primary"
              xstyle={styles.action}
              disabled={!allowEmpty && !shown.trim()}
            >
              {submitLabel}
            </Button>
          </Modal.Footer>
        </form>
      </Modal.Content>
    </Modal.Root>
  );
}
