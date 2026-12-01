import { useState } from "react";
import { useIsPhone } from "../../hooks/useIsPhone";
import { Button } from "../../ui/button";
import { Input } from "../../ui/input";
import { ResponsiveDialog } from "../../ui/sheet";
import { IconX } from "../icons";

const CLOSE_GLYPH = <IconX size={22} />;

/** Slack's Add link: the words to show and where they go. Opened with the
 *  selected text as the words, or a selected URL as the link. */
export function LinkDialog({
  initial,
  onSave,
  onClose,
}: {
  /** What was selected; null keeps the dialog closed. */
  initial: { text: string; url: string } | null;
  onSave: (text: string, url: string) => void;
  onClose: () => void;
}) {
  const phone = useIsPhone();
  return (
    <ResponsiveDialog
      open={initial !== null}
      onClose={onClose}
      phone={phone}
      label="Add link"
      modalClassName="flex w-110 max-w-full flex-col gap-4 p-5"
      sheetClassName="flex flex-col gap-4 px-5 pb-5"
    >
      {initial && (
        <LinkForm initial={initial} onSave={onSave} onClose={onClose} />
      )}
    </ResponsiveDialog>
  );
}

function LinkForm({
  initial,
  onSave,
  onClose,
}: {
  initial: { text: string; url: string };
  onSave: (text: string, url: string) => void;
  onClose: () => void;
}) {
  const [text, setText] = useState(initial.text);
  const [url, setUrl] = useState(initial.url);
  const link = url.trim();
  const valid =
    /^(https?:\/\/|mailto:)\S+$/i.test(link) ||
    /^[\w-]+(\.[\w-]+)+\S*$/.test(link);
  const save = () => {
    if (!valid) return;
    onSave(text.trim(), /^[a-z]+:/i.test(link) ? link : `https://${link}`);
  };
  return (
    <>
      <div className="flex items-center gap-2">
        <h2 className="m-0 flex-1 text-dialog-title font-bold text-fg">
          Add link
        </h2>
        <Button
          variant="ghost"
          size="md"
          icon={CLOSE_GLYPH}
          aria-label="Close"
          onClick={onClose}
        />
      </div>
      <label className="flex flex-col gap-1.5">
        <span className="text-label font-medium text-fg">Text</span>
        <Input
          value={text}
          placeholder="Optional"
          autoFocus={!initial.text}
          onChange={(event) => setText(event.target.value)}
        />
      </label>
      <label className="flex flex-col gap-1.5">
        <span className="text-label font-medium text-fg">Link</span>
        <Input
          value={url}
          type="url"
          placeholder="https://"
          autoFocus={!!initial.text}
          onChange={(event) => setUrl(event.target.value)}
          onKeyDown={(event) => {
            if (event.key !== "Enter" || event.nativeEvent.isComposing) return;
            event.preventDefault();
            save();
          }}
        />
      </label>
      <div className="flex justify-end gap-2">
        <Button variant="ghost" onClick={onClose}>
          Cancel
        </Button>
        <Button variant="primary" disabled={!valid} onClick={save}>
          Save
        </Button>
      </div>
    </>
  );
}
