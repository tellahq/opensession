import * as stylex from "@stylexjs/stylex";
import { useState } from "react";
import { Button } from "../../ui/button";
import { InlineAlert } from "../../ui/state";
import { Textarea } from "../../ui/input";
import { Modal } from "../../ui/modal";
import { font, space, text } from "../../ui/tokens.stylex";

/**
 * Edit a block's source in a plain text field: a LaTeX equation, or Markdown
 * the editor keeps as written.
 */
export function SourceEditDialog({
  open,
  title,
  description,
  initial,
  placeholder,
  error,
  onSave,
  onClose,
}: {
  open: boolean;
  title: string;
  description?: string;
  initial: string;
  placeholder?: string;
  /** Why the last save was not written. The dialog stays open with it,
   *  so the text can still be copied. */
  error?: string;
  onSave: (value: string) => void;
  onClose: () => void;
}) {
  return (
    <Modal.Root open={open} onOpenChange={(next) => !next && onClose()}>
      <Modal.Content width="lg">
        <Modal.Header title={title} description={description} />
        <SourceForm
          initial={initial}
          placeholder={placeholder}
          error={error}
          onSave={onSave}
          onClose={onClose}
        />
      </Modal.Content>
    </Modal.Root>
  );
}

/** The field, mounted while the dialog is open: each opening starts from
 *  the block's current source. */
function SourceForm({
  initial,
  placeholder,
  error,
  onSave,
  onClose,
}: {
  initial: string;
  placeholder?: string;
  error?: string;
  onSave: (value: string) => void;
  onClose: () => void;
}) {
  const [value, setValue] = useState(initial);
  return (
    <form
      {...stylex.props(styles.form)}
      onSubmit={(event) => {
        event.preventDefault();
        onSave(value);
      }}
    >
      <Textarea
        autoFocus
        rows={6}
        value={value}
        placeholder={placeholder}
        spellCheck={false}
        onChange={(event) => setValue(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === "Enter" && (event.metaKey || event.ctrlKey)) {
            event.preventDefault();
            onSave(value);
          }
        }}
        xstyle={styles.source}
      />
      {error && <InlineAlert appearance="plain">{error}</InlineAlert>}
      <Modal.Footer>
        <Button variant="ghost" onClick={onClose}>
          Cancel
        </Button>
        <Button type="submit" variant="primary">
          Save
        </Button>
      </Modal.Footer>
    </form>
  );
}

const styles = stylex.create({
  form: { display: "flex", flexDirection: "column", gap: space.s16 },
  source: { fontFamily: font.mono },
});
