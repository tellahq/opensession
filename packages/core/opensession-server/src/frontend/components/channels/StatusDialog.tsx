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
import * as stylex from "@stylexjs/stylex";
import { channelScale } from "../../lib/channels.stylex";
import { focusStyles } from "../../ui/focus-styles";
import {
  color,
  controlHeight,
  corner,
  media,
  motion,
  radius,
  space,
  text as type,
  weight,
} from "../../ui/tokens.stylex";
import {
  CHANNEL_DIALOG_MODAL_NARROW,
  CHANNEL_DIALOG_SHEET,
} from "../../lib/channel-dialog";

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
      modalXstyle={CHANNEL_DIALOG_MODAL_NARROW}
      sheetXstyle={CHANNEL_DIALOG_SHEET}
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
  const [emoji, setEmoji] = useState({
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
      <div {...stylex.props(styles.head)}>
        <h2 {...stylex.props(styles.title)}>Set a status</h2>
        <Button
          variant="ghost"
          size="md"
          icon={CLOSE_GLYPH}
          aria-label="Close"
          onClick={onClose}
        />
      </div>
      <div {...stylex.props(styles.head)}>
        <EmojiPicker
          align="start"
          side="bottom"
          tooltip="Pick an emoji"
          onPick={(entry) =>
            // A workspace emoji shows as its image, as a set status does.
            setEmoji({ char: entry.url ?? entry.char, code: `:${entry.name}:` })
          }
          trigger={
            <Button
              variant="soft"
              size="md"
              aria-label="Status emoji"
              icon={
                /^(https?|data):/.test(emoji.char) ? (
                  <img
                    src={emoji.char}
                    alt=""
                    {...stylex.props(styles.customEmoji)}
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
          xstyle={styles.grow}
          onChange={(event) => setText(event.target.value)}
          onKeyDown={(event) => {
            if (event.key !== "Enter" || event.nativeEvent.isComposing) return;
            event.preventDefault();
            save();
          }}
        />
      </div>
      {empty ? (
        <div {...stylex.props(styles.presets)}>
          <span {...stylex.props(styles.presetsLabel)}>Suggestions</span>
          {STATUS_PRESETS.map((preset) => (
            <ListRow
              key={preset.text}
              variant="bare"
              onClick={() => {
                setText(preset.text);
                setEmoji({ char: preset.emoji, code: preset.code });
                setClearAfter(preset.clearAfter);
              }}
              xstyle={[styles.preset, focusStyles.ringInset]}
            >
              <span aria-hidden {...stylex.props(styles.presetEmoji)}>
                {preset.emoji}
              </span>
              <span {...stylex.props(styles.presetText)}>{preset.text}</span>
              <span {...stylex.props(styles.presetWhen)}>
                {CLEAR_AFTER.find((c) => c.id === preset.clearAfter)?.label}
              </span>
            </ListRow>
          ))}
        </div>
      ) : (
        <label {...stylex.props(styles.clearAfter)}>
          <span {...stylex.props(styles.grow, styles.clearLabel)}>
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
      <div {...stylex.props(styles.head)}>
        {had && (
          <Button
            variant="ghost"
            onClick={() => onSave({ text: "", emoji: "", expiresAt: 0 })}
          >
            Clear status
          </Button>
        )}
        <span {...stylex.props(styles.grow)} />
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

const styles = stylex.create({
  customEmoji: {
    width: channelScale.inlineEmoji,
    height: channelScale.inlineEmoji,
    objectFit: "contain",
  },
  head: { display: "flex", alignItems: "center", gap: space.s8 },
  title: {
    margin: 0,
    flex: "1 1 0%",
    fontSize: type.dialogTitle,
    fontWeight: weight.bold,
    color: color.fg,
  },
  grow: { flex: "1 1 0%" },
  presets: { display: "flex", flexDirection: "column" },
  presetsLabel: {
    paddingInline: space.s4,
    paddingBottom: space.s4,
    fontSize: type.meta,
    fontWeight: weight.regular,
    color: color.dim,
  },
  /** A suggested status: its emoji, its words and how long it lasts. */
  preset: {
    display: "flex",
    width: "100%",
    minWidth: 0,
    alignItems: "center",
    gap: space.s12,
    textAlign: "left",
    borderRadius: radius.lg,
    ["cornerShape"]: corner.squircle,
    padding: space.s8,
    minHeight: { default: null, [media.phone]: controlHeight.touch },
    backgroundColor: {
      default: null,
      ":hover": { default: null, [media.hover]: color.hover },
    },
    transitionProperty:
      "color, background-color, border-color, outline-color, text-decoration-color, fill, stroke",
    transitionDuration: motion.micro,
    transitionTimingFunction: motion.ease,
  },
  presetEmoji: { width: space.s24, textAlign: "center", fontSize: type.body },
  presetText: { fontSize: type.body, color: color.fg },
  presetWhen: {
    fontSize: type.meta,
    fontWeight: weight.regular,
    color: color.faint,
  },
  clearAfter: { display: "flex", alignItems: "center", gap: space.s12 },
  clearLabel: {
    fontSize: type.label,
    fontWeight: weight.medium,
    color: color.fg,
  },
});
