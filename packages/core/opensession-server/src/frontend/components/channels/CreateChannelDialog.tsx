import { useState } from "react";
import {
  channelNameProblem,
  slackChannelName,
} from "../../../shared/slack-share";
import { useIsPhone } from "../../hooks/useIsPhone";
import { createChannel } from "../../lib/api/slack-channels";
import { errorMessage } from "../../lib/error-message";
import { refreshConversations } from "../../lib/slack-conversations";
import { Button } from "../../ui/button";
import { Checkbox } from "../../ui/checkbox";
import { Input } from "../../ui/input";
import { ResponsiveDialog } from "../../ui/sheet";
import { toast } from "../../ui/toast";
import { IconX } from "../icons";

const CLOSE_GLYPH = <IconX size={22} />;

/** Slack's Create a channel: a name, written the way Slack will write it,
 *  and whether only invited people can find it. */
export function CreateChannelDialog({
  open,
  taken,
  onClose,
  onCreated,
}: {
  open: boolean;
  /** Names already in use, to say so before Slack does. */
  taken: readonly string[];
  onClose: () => void;
  onCreated: (id: string) => void;
}) {
  const phone = useIsPhone();
  const [draft, setDraft] = useState("");
  const [isPrivate, setPrivate] = useState(false);
  const [busy, setBusy] = useState(false);
  const name = slackChannelName(draft);
  const problem = draft ? channelNameProblem(name, taken) : null;

  const close = () => {
    setDraft("");
    setPrivate(false);
    onClose();
  };
  async function create() {
    if (!draft || channelNameProblem(name, taken)) return;
    setBusy(true);
    const made = await createChannel({ name, private: isPrivate }).catch(
      (e) => {
        toast(errorMessage(e, "Couldn't create the channel"), {
          variant: "error",
        });
        return null;
      },
    );
    setBusy(false);
    if (!made) return;
    void refreshConversations();
    toast(`Created #${made.name}`);
    close();
    onCreated(made.id);
  }

  return (
    <ResponsiveDialog
      open={open}
      onClose={close}
      phone={phone}
      label="Create a channel"
      modalClassName="flex w-120 max-w-full flex-col gap-4 p-5"
      sheetClassName="flex flex-col gap-4 px-5 pb-5"
    >
      <div className="flex items-center gap-2">
        <h2 className="m-0 flex-1 text-dialog-title font-bold text-fg">
          Create a channel
        </h2>
        <Button
          variant="ghost"
          size="md"
          icon={CLOSE_GLYPH}
          aria-label="Close"
          onClick={close}
        />
      </div>
      <div className="flex flex-col gap-1.5">
        <Input
          aria-label="Name"
          placeholder="e.g. q4-launch"
          value={draft}
          maxLength={80}
          autoFocus
          onChange={(event) => setDraft(event.target.value)}
          onKeyDown={(event) => {
            if (event.key !== "Enter" || event.nativeEvent.isComposing) return;
            event.preventDefault();
            void create();
          }}
        />
        <span
          className={problem ? "text-meta text-red" : "text-meta text-faint"}
        >
          {problem ??
            (name && name !== draft
              ? `It will be #${name}`
              : "Lowercase, without spaces or periods.")}
        </span>
      </div>
      <label className="flex min-h-8 cursor-pointer items-start gap-2 select-none phone:min-h-11">
        <Checkbox
          checked={isPrivate}
          onCheckedChange={(checked) => setPrivate(checked === true)}
          className="mt-0.5"
        />
        <span className="flex flex-col">
          <span className="text-body text-fg">Make private</span>
          <span className="text-meta text-dim">
            Only people you invite can find and join it.
          </span>
        </span>
      </label>
      <div className="flex justify-end gap-2">
        <Button variant="ghost" onClick={close}>
          Cancel
        </Button>
        <Button
          variant="primary"
          disabled={!draft || !!problem || busy}
          onClick={() => void create()}
        >
          Create
        </Button>
      </div>
    </ResponsiveDialog>
  );
}
