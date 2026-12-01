import { useEffect, useState } from "react";
import { Button } from "../../ui/button";
import { Textarea } from "../../ui/input";
import { Modal } from "../../ui/modal";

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
  const [value, setValue] = useState(initial);
  useEffect(() => {
    if (open) setValue(initial);
  }, [open, initial]);
  return (
    <Modal.Root open={open} onOpenChange={(next) => !next && onClose()}>
      <Modal.Content width="lg">
        <Modal.Header title={title} description={description} />
        <form
          className="flex flex-col gap-4"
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
            className="font-mono"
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
      </Modal.Content>
    </Modal.Root>
  );
}
