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
      modalClassName="flex w-120 max-w-full flex-col gap-3 p-5"
      sheetClassName="flex flex-col gap-3 px-5 pb-5"
    >
      <div className="flex items-center gap-2">
        <h2 className="m-0 flex-1 text-dialog-title font-bold text-fg">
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
        className="w-full"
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
        <div className="flex min-w-0 flex-col gap-0.5 border-l-4 border-line-strong pl-3">
          <span className="text-body font-bold text-fg">
            {message.userName}
          </span>
          <span className="line-clamp-3 min-w-0 text-body text-dim [&_*]:text-dim">
            <SlackText text={message.text} />
          </span>
        </div>
      )}
      <div className="flex justify-end gap-2">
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
