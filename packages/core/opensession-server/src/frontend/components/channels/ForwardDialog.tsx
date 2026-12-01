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
  CHANNEL_DIALOG_MODAL_TIGHT,
  CHANNEL_DIALOG_SHEET_TIGHT,
} from "../../lib/channel-dialog";
import { useState } from "react";
import { useIsPhone } from "../../hooks/useIsPhone";
import {
  forwardMessage,
  type ChannelMessage,
} from "../../lib/api/slack-channels";
import { switcherEntries } from "../../lib/channel-switcher";
import { errorMessage } from "../../lib/error-message";
import { useSlackConversations } from "../../lib/slack-conversations";
import { Button } from "../../ui/button";
import { SearchSelect } from "../../ui/combobox";
import { Textarea } from "../../ui/input";
import { ResponsiveDialog } from "../../ui/sheet";
import { toast } from "../../ui/toast";
import { IconX } from "../icons";
import { SlackText } from "./SlackText";

const CLOSE_GLYPH = <IconX size={22} />;

/**
 * Slack's Forward message: pick where it goes, add a note if you like, and
 * the message follows as a link Slack shows in full.
 */
export function ForwardDialog({
  message,
  from,
  onClose,
}: {
  /** The message to forward; null closes the dialog. */
  message: ChannelMessage | null;
  /** The conversation it is in. */
  from: string;
  onClose: () => void;
}) {
  const phone = useIsPhone();
  const { payload } = useSlackConversations();
  const [target, setTarget] = useState<string | null>(null);
  const [comment, setComment] = useState("");
  const [busy, setBusy] = useState(false);

  const close = () => {
    setTarget(null);
    setComment("");
    onClose();
  };
  const entries = switcherEntries(payload?.conversations ?? []);
  const picked = entries.find((entry) => entry.id === target);

  async function send() {
    if (!message || !target) return;
    setBusy(true);
    const ok = await forwardMessage(target, { from, ts: message.ts, comment })
      .then(() => true)
      .catch((e) => {
        toast(errorMessage(e, "Couldn't forward the message"), {
          variant: "error",
        });
        return false;
      });
    setBusy(false);
    if (!ok) return;
    toast(`Forwarded to ${picked?.label ?? "the conversation"}`);
    close();
  }

  return (
    <ResponsiveDialog
      open={message !== null}
      onClose={close}
      phone={phone}
      label="Forward message"
      modalClassName={CHANNEL_DIALOG_MODAL_TIGHT}
      sheetClassName={CHANNEL_DIALOG_SHEET_TIGHT}
    >
      <div {...stylex.props(styles.head)}>
        <h2 {...stylex.props(styles.title)}>
          Forward message
        </h2>
        <Button
          variant="ghost"
          size="md"
          icon={CLOSE_GLYPH}
          aria-label="Close"
          onClick={close}
        />
      </div>
      <SearchSelect
        label="Forward to"
        align="start"
        autoHighlight
        value={target ?? ""}
        options={entries.map((entry) => ({
          value: entry.id,
          label: entry.label,
        }))}
        placeholder="Choose a channel or person"
        searchPlaceholder="Search conversations"
        emptyText="No conversation by that name"
        onChange={setTarget}
      />
      <Textarea
        aria-label="Add a message"
        placeholder="Add a message, if you like"
        rows={2}
        value={comment}
        onChange={(event) => setComment(event.target.value)}
      />
      {message && (
        <div {...stylex.props(styles.quote)}>
          <span {...stylex.props(styles.author)}>
            {message.userName}
          </span>
          <span {...stylex.props(styles.excerpt)}>
            <SlackText text={message.text} xstyle={styles.excerptText} muted />
          </span>
        </div>
      )}
      <div {...stylex.props(styles.footer)}>
        <Button variant="ghost" onClick={close}>
          Cancel
        </Button>
        <Button
          variant="primary"
          disabled={!target || busy}
          onClick={() => void send()}
        >
          Forward
        </Button>
      </div>
    </ResponsiveDialog>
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
  /** The message being forwarded, quoted under the note. */
  quote: {
    display: "flex",
    minWidth: 0,
    flexDirection: "column",
    gap: space.s2,
    borderLeftWidth: stroke.bar,
    borderLeftStyle: "solid",
    borderLeftColor: color.lineStrong,
    paddingLeft: space.s12,
  },
  author: { fontSize: text.body, fontWeight: weight.bold, color: color.fg },
  excerpt: {
    overflow: "hidden",
    display: "-webkit-box",
    WebkitBoxOrient: "vertical",
    WebkitLineClamp: 3,
    minWidth: 0,
    fontSize: text.body,
    color: color.dim,
  },
  excerptText: { color: color.dim },
});
