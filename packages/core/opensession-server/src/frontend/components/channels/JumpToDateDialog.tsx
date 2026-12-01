import { useState } from "react";
import * as stylex from "@stylexjs/stylex";
import { useIsPhone } from "../../hooks/useIsPhone";
import { Button } from "../../ui/button";
import { Input } from "../../ui/input";
import { ResponsiveDialog } from "../../ui/sheet";
import { color, space, text, weight } from "../../ui/tokens.stylex";
import {
  CHANNEL_DIALOG_MODAL_COMPACT,
  CHANNEL_DIALOG_SHEET,
} from "../../lib/channel-dialog";
import { IconX } from "../icons";

const CLOSE_GLYPH = <IconX size={22} />;

/** "YYYY-MM-DD" for today, the latest a jump can go. */
function today(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

/** Slack's "Jump to a specific date": pick a day, open the conversation at
 *  its first message. */
export function JumpToDateDialog({
  open,
  onJump,
  onClose,
}: {
  open: boolean;
  /** The day's start, local time. */
  onJump: (date: Date) => void;
  onClose: () => void;
}) {
  const phone = useIsPhone();
  const [value, setValue] = useState("");
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  const go = () => {
    if (!match) return;
    onJump(new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3])));
    setValue("");
  };
  return (
    <ResponsiveDialog
      open={open}
      onClose={onClose}
      phone={phone}
      label="Jump to a date"
      modalXstyle={CHANNEL_DIALOG_MODAL_COMPACT}
      sheetXstyle={CHANNEL_DIALOG_SHEET}
    >
      <div {...stylex.props(styles.head)}>
        <h2 {...stylex.props(styles.title)}>Jump to a date</h2>
        <Button
          variant="ghost"
          size="md"
          icon={CLOSE_GLYPH}
          aria-label="Close"
          onClick={onClose}
        />
      </div>
      <Input
        type="date"
        aria-label="Date"
        value={value}
        max={today()}
        autoFocus
        onChange={(event) => setValue(event.target.value)}
        onKeyDown={(event) => {
          if (event.key !== "Enter") return;
          event.preventDefault();
          go();
        }}
      />
      <div {...stylex.props(styles.actions)}>
        <Button variant="ghost" onClick={onClose}>
          Cancel
        </Button>
        <Button variant="primary" disabled={!match} onClick={go}>
          Jump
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
  actions: { display: "flex", justifyContent: "flex-end", gap: space.s8 },
});
