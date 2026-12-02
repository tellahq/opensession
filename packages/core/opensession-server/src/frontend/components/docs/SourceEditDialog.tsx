import * as stylex from "@stylexjs/stylex";
import { useState } from "react";
import { Button } from "../../ui/button";
import { Textarea } from "../../ui/input";
import { Modal } from "../../ui/modal";
import { font, space } from "../../ui/tokens.stylex";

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
  onSave,
  onClose,
}: {
  open: boolean;
  title: string;
  description?: string;
  initial: string;
  placeholder?: string;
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
  onSave,
  onClose,
}: {
  initial: string;
  placeholder?: string;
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
