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
import { cn } from "../../ui/cn";
import { Input, Textarea } from "../../ui/input";
import { ListRow } from "../../ui/list-row";
import { ResponsiveDialog } from "../../ui/sheet";
import { toast } from "../../ui/toast";
import { IconCheck, IconX } from "../icons";
import { ConversationGlyph } from "./ConversationList";
import { SlackText } from "./SlackText";

const CLOSE_GLYPH = <IconX size={22} />;
const PICKED_GLYPH = (
  <IconCheck size={20} className="ml-auto shrink-0 text-accent" />
);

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
  const [query, setQuery] = useState("");
  const [target, setTarget] = useState<string | null>(null);
  const [comment, setComment] = useState("");
  const [busy, setBusy] = useState(false);

  const close = () => {
    setQuery("");
    setTarget(null);
    setComment("");
    onClose();
  };
  const q = query.trim().replace(/^[#@]/, "").toLowerCase();
  const entries = switcherEntries(payload?.conversations ?? []);
  const shown = entries
    .filter((entry) => !q || entry.label.toLowerCase().includes(q))
    .slice(0, 50);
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
      <Input
        type="search"
        aria-label="Forward to"
        placeholder="Forward to a channel or person"
        value={query}
        autoFocus
        onChange={(event) => setQuery(event.target.value)}
      />
      <div
        role="listbox"
        aria-label="Conversations"
        className="-mx-2 flex max-h-60 min-h-0 flex-col overflow-y-auto"
      >
        {shown.map((entry) => {
          const conversation = payload?.conversations.find(
            (c) => c.id === entry.id,
          );
          return (
            <ListRow
              key={entry.id}
              role="option"
              aria-selected={entry.id === target}
              onClick={() => setTarget(entry.id)}
              className={cn(
                "items-center gap-2 rounded-lg px-2 py-1.5 phone:min-h-11",
                entry.id === target ? "bg-selected" : "hover:bg-hover",
              )}
            >
              {conversation && (
                <ConversationGlyph conversation={conversation} size={20} />
              )}
              <span className="min-w-0 truncate text-body text-fg">
                {entry.label}
              </span>
              {entry.id === target && PICKED_GLYPH}
            </ListRow>
          );
        })}
        {!shown.length && (
          <p className="m-0 px-2 py-4 text-body text-faint">
            No conversation by that name
          </p>
        )}
      </div>
      <Textarea
        aria-label="Add a message"
        placeholder="Add a message, if you like"
        rows={2}
        value={comment}
        onChange={(event) => setComment(event.target.value)}
      />
      {message && (
        <div className="flex flex-col gap-0.5 rounded-xl bg-panel px-4 py-3">
          <span className="text-label font-semibold text-fg">
            {message.userName}
          </span>
          <span className="line-clamp-3 min-w-0 text-dim [&_*]:text-dim">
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
