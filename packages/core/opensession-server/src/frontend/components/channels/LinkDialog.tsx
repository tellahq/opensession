import * as stylex from "@stylexjs/stylex";
import { classString } from "../../ui/sx";
import {
  color,
  controlHeight,
  corner,
  media,
  motion,
  radius,
  space,
  stroke,
  text,
  weight,
} from "../../ui/tokens.stylex";
import { channelScale } from "../../lib/channels.stylex";
import {
  CHANNEL_DIALOG_MODAL_NARROW,
  CHANNEL_DIALOG_SHEET,
} from "../../lib/channel-dialog";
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
      modalClassName={CHANNEL_DIALOG_MODAL_NARROW}
      sheetClassName={CHANNEL_DIALOG_SHEET}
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
      <div {...stylex.props(styles.head)}>
        <h2 {...stylex.props(styles.title)}>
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
      <label {...stylex.props(styles.field)}>
        <span {...stylex.props(styles.label)}>Text</span>
        <Input
          value={text}
          placeholder="Optional"
          autoFocus={!initial.text}
          onChange={(event) => setText(event.target.value)}
        />
      </label>
      <label {...stylex.props(styles.field)}>
        <span {...stylex.props(styles.label)}>Link</span>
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
      <div {...stylex.props(styles.footer)}>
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

const styles = stylex.create({
  head: { display: "flex", alignItems: "center", gap: space.s8 },
  title: {
    margin: 0,
    flex: "1 1 0%",
    fontSize: text.dialogTitle,
    fontWeight: weight.bold,
    color: color.fg,
  },
  footer: { display: "flex", justifyContent: "flex-end", gap: space.s8 },
  field: { display: "flex", flexDirection: "column", gap: space.s6 },
  label: { fontSize: text.label, fontWeight: weight.medium, color: color.fg },
});
