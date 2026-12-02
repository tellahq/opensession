import { useState } from "react";
import { useIsPhone } from "../../hooks/useIsPhone";
import {
  CLEAR_AFTER,
  STATUS_PRESETS,
  statusExpiration,
  type ClearAfter,
  type StatusBody,
} from "../../../shared/slack-status";
import { Button } from "../../ui/button";
import { Input } from "../../ui/input";
import { ListRow } from "../../ui/list-row";
import { OptionSelect } from "../../ui/select";
import { ResponsiveDialog } from "../../ui/sheet";
import { IconSmile, IconX } from "../icons";
import { EmojiPicker } from "./EmojiPicker";

const CLOSE_GLYPH = <IconX size={22} />;
const SMILE_GLYPH = <IconSmile size={22} />;
const CLEAR_OPTIONS = CLEAR_AFTER.map(({ id, label }) => ({
  value: id,
  label,
}));

/** The status you have, to start the form from. */
export interface CurrentStatus {
  text: string;
  /** The emoji as a character, and as Slack names it. */
  emoji: string;
  code: string;
}

/** Slack's Set a status: an emoji, a few words, and when it clears, with
 *  Slack's suggestions while the words are empty. */
export function StatusDialog({
  current,
  onSave,
  onClose,
}: {
  /** null keeps the dialog closed. */
  current: CurrentStatus | null;
  onSave: (body: StatusBody) => void;
  onClose: () => void;
}) {
  const phone = useIsPhone();
  return (
    <ResponsiveDialog
      open={current !== null}
      onClose={onClose}
      phone={phone}
      label="Set a status"
      modalClassName="flex w-110 max-w-full flex-col gap-4 p-5"
      sheetClassName="flex flex-col gap-4 px-5 pb-5"
    >
      {current && (
        <StatusForm current={current} onSave={onSave} onClose={onClose} />
      )}
    </ResponsiveDialog>
  );
}

function StatusForm({
  current,
  onSave,
  onClose,
}: {
  current: CurrentStatus;
  onSave: (body: StatusBody) => void;
  onClose: () => void;
}) {
  const [text, setText] = useState(current.text);
  const [emoji, setEmoji] = useState<{
    char: string;
    code: string;
    /** A custom emoji's image. */
    url?: string;
  }>({
    char: current.emoji,
    code: current.code,
  });
  const [clearAfter, setClearAfter] = useState<ClearAfter>("today");
  const empty = !text.trim() && !emoji.code;
  const save = () => {
    if (empty) return;
    onSave({
      text: text.trim(),
      // Slack's own default, as its status field shows it.
      emoji: emoji.code || ":speech_balloon:",
      expiresAt: statusExpiration(clearAfter),
    });
  };
  const had = !!(current.text || current.code);
  return (
    <>
      <div className="flex items-center gap-2">
        <h2 className="m-0 flex-1 text-dialog-title font-bold text-fg">
          Set a status
        </h2>
        <Button
          variant="ghost"
          size="md"
          icon={CLOSE_GLYPH}
          aria-label="Close"
          onClick={onClose}
        />
      </div>
      <div className="flex items-center gap-2">
        <EmojiPicker
          align="start"
          side="bottom"
          tooltip="Pick an emoji"
          onPick={(entry) =>
            setEmoji({
              char: entry.char,
              code: `:${entry.name}:`,
              url: entry.url,
            })
          }
          trigger={
            <Button
              variant="soft"
              size="md"
              aria-label="Status emoji"
              icon={
                emoji.url ? (
                  <img
                    src={emoji.url}
                    alt=""
                    className="size-5 object-contain"
                  />
                ) : emoji.char ? (
                  <span>{emoji.char}</span>
                ) : (
                  SMILE_GLYPH
                )
              }
            />
          }
        />
        <Input
          value={text}
          maxLength={100}
          autoFocus
          aria-label="Status"
          placeholder="What's your status?"
          className="flex-1"
          onChange={(event) => setText(event.target.value)}
          onKeyDown={(event) => {
            if (event.key !== "Enter" || event.nativeEvent.isComposing) return;
            event.preventDefault();
            save();
          }}
        />
      </div>
      {empty ? (
        <div className="flex flex-col">
          <span className="px-1 pb-1 text-meta text-dim">Suggestions</span>
          {STATUS_PRESETS.map((preset) => (
            <ListRow
              key={preset.text}
              align="center"
              onClick={() => {
                setText(preset.text);
                setEmoji({ char: preset.emoji, code: preset.code });
                setClearAfter(preset.clearAfter);
              }}
              className="gap-3 rounded-lg px-2 py-2 hover:bg-hover phone:min-h-11"
            >
              <span aria-hidden className="w-6 text-center text-body">
                {preset.emoji}
              </span>
              <span className="text-body text-fg">{preset.text}</span>
              <span className="text-meta text-faint">
                {CLEAR_AFTER.find((c) => c.id === preset.clearAfter)?.label}
              </span>
            </ListRow>
          ))}
        </div>
      ) : (
        <label className="flex items-center gap-3">
          <span className="flex-1 text-label font-medium text-fg">
            Clear after
          </span>
          <OptionSelect
            label="Clear after"
            value={clearAfter}
            options={CLEAR_OPTIONS}
            onChange={setClearAfter}
          />
        </label>
      )}
      <div className="flex items-center gap-2">
        {had && (
          <Button
            variant="ghost"
            onClick={() => onSave({ text: "", emoji: "", expiresAt: 0 })}
          >
            Clear status
          </Button>
        )}
        <span className="flex-1" />
        <Button variant="ghost" onClick={onClose}>
          Cancel
        </Button>
        <Button variant="primary" disabled={empty} onClick={save}>
          Save
        </Button>
      </div>
    </>
  );
}
