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
  CHANNEL_DIALOG_MODAL,
  CHANNEL_DIALOG_SHEET,
} from "../../lib/channel-dialog";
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
      modalClassName={CHANNEL_DIALOG_MODAL}
      sheetClassName={CHANNEL_DIALOG_SHEET}
    >
      <div {...stylex.props(styles.head)}>
        <h2 {...stylex.props(styles.title)}>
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
      <div {...stylex.props(styles.field)}>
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
          {...stylex.props(styles.hint, problem != null && styles.problem)}
        >
          {problem ??
            (name && name !== draft
              ? `It will be #${name}`
              : "Lowercase, without spaces or periods.")}
        </span>
      </div>
      <label {...stylex.props(styles.option)}>
        <Checkbox
          checked={isPrivate}
          onCheckedChange={(checked) => setPrivate(checked === true)}
          className={classString(styles.check)}
        />
        <span {...stylex.props(styles.optionText)}>
          <span {...stylex.props(styles.optionLabel)}>Make private</span>
          <span {...stylex.props(styles.optionHint)}>
            Only people you invite can find and join it.
          </span>
        </span>
      </label>
      <div {...stylex.props(styles.footer)}>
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
  hint: { fontSize: text.meta, fontWeight: weight.regular, color: color.faint },
  problem: { color: color.red },
  option: {
    display: "flex",
    minHeight: { default: controlHeight.md, [media.phone]: controlHeight.touch },
    cursor: "pointer",
    alignItems: "flex-start",
    gap: space.s8,
    userSelect: "none",
  },
  check: { marginTop: space.s2 },
  optionText: { display: "flex", flexDirection: "column" },
  optionLabel: { fontSize: text.body, color: color.fg },
  optionHint: { fontSize: text.meta, fontWeight: weight.regular, color: color.dim },
});
