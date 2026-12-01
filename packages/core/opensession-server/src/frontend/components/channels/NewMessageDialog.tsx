import * as stylex from "@stylexjs/stylex";
import { channelState } from "../../lib/channel-page";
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
import { useEffect, useState } from "react";
import type { SlackMentionUser } from "../../../shared/slack-mentions";
import { useIsPhone } from "../../hooks/useIsPhone";
import { fetchSlackUsers } from "../../lib/api/shipped-changes";
import { startConversation } from "../../lib/channel-open";
import { pickCandidates } from "../../lib/new-message-model";
import { Button } from "../../ui/button";
import { focusStyles } from "../../ui/focus-styles";
import { Input } from "../../ui/input";
import { ListRow } from "../../ui/list-row";
import { ResponsiveDialog } from "../../ui/sheet";
import { LoadingState } from "../../ui/state";
import { IconX } from "../icons";
import { UserAvatar } from "../UserAvatar";

const CLOSE_GLYPH = <IconX size={22} />;
const REMOVE_GLYPH = <IconX size={14} dense />;
/** Slack's group messages hold up to nine people with you. */
const MAX_PEOPLE = 8;

/**
 * Slack's New message: pick one person for a direct message or several for
 * a group message, then open it (or the one you already have with them).
 */
export function NewMessageDialog({
  open,
  onClose,
  onOpened,
}: {
  open: boolean;
  onClose: () => void;
  /** The conversation is ready: show it. */
  onOpened: (id: string) => void;
}) {
  const phone = useIsPhone();
  const [people, setPeople] = useState<SlackMentionUser[] | null>(null);
  const [query, setQuery] = useState("");
  const [picked, setPicked] = useState<SlackMentionUser[]>([]);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (!open) return;
    let alive = true;
    void fetchSlackUsers().then((users) => alive && setPeople(users));
    return () => {
      alive = false;
    };
  }, [open]);

  const close = () => {
    setQuery("");
    setPicked([]);
    onClose();
  };
  const full = picked.length >= MAX_PEOPLE;
  const candidates = people
    ? pickCandidates(people, query, new Set(picked.map((p) => p.id)))
    : [];
  function pick(person: SlackMentionUser) {
    if (full) return;
    setPicked([...picked, person]);
    setQuery("");
  }
  async function start() {
    if (!picked.length) return;
    setBusy(true);
    const id = await startConversation(picked.map((p) => p.id));
    setBusy(false);
    if (!id) return;
    close();
    onOpened(id);
  }

  return (
    <ResponsiveDialog
      open={open}
      onClose={close}
      phone={phone}
      label="New message"
      modalXstyle={CHANNEL_DIALOG_MODAL_TIGHT}
      sheetXstyle={CHANNEL_DIALOG_SHEET_TIGHT}
    >
      <div {...stylex.props(styles.head)}>
        <h2 {...stylex.props(styles.title)}>New message</h2>
        <Button
          variant="ghost"
          size="md"
          icon={CLOSE_GLYPH}
          aria-label="Close"
          onClick={close}
        />
      </div>
      {!!picked.length && (
        <div {...stylex.props(styles.picked)} aria-label="To">
          {picked.map((person) => (
            <ListRow
              key={person.id}
              aria-label={`Remove ${person.realName || person.name}`}
              onClick={() =>
                setPicked(picked.filter((p) => p.id !== person.id))
              }
              variant="bare"
              xstyle={[styles.chip, focusStyles.ringInset]}
            >
              <UserAvatar
                name={person.realName || person.name}
                image={person.image}
                size={20}
                style={{ borderRadius: radius.sm }}
              />
              {person.realName || person.name}
              <span {...stylex.props(styles.faint)}>{REMOVE_GLYPH}</span>
            </ListRow>
          ))}
        </div>
      )}
      <Input
        type="search"
        aria-label="To"
        placeholder={
          full
            ? "That's as many as a group message holds"
            : picked.length
              ? "Add someone else"
              : "Who do you want to message?"
        }
        value={query}
        disabled={full}
        autoFocus
        onChange={(event) => setQuery(event.target.value)}
        onKeyDown={(event) => {
          if (event.nativeEvent.isComposing) return;
          if (event.key === "Enter") {
            event.preventDefault();
            const first = candidates[0];
            if (query.trim() && first) pick(first);
            else void start();
          }
          if (event.key === "Backspace" && !query && picked.length)
            setPicked(picked.slice(0, -1));
        }}
      />
      <div {...stylex.props(styles.list)}>
        {people === null ? (
          <LoadingState xstyle={channelState.pad32} />
        ) : !candidates.length ? (
          <p {...stylex.props(styles.none)}>
            {query ? "No one by that name" : "Everyone's picked"}
          </p>
        ) : (
          candidates.map((person) => (
            <ListRow
              key={person.id}
              disabled={full}
              onClick={() => pick(person)}
              variant="bare"
              xstyle={[styles.person, focusStyles.ringInset]}
            >
              <UserAvatar
                name={person.realName || person.name}
                image={person.image}
                size={32}
                className={classString(styles.shrink0)}
                style={{ borderRadius: radius.md }}
              />
              <span {...stylex.props(styles.truncate, styles.name)}>
                {person.realName || person.name}
              </span>
              {person.realName && (
                <span {...stylex.props(styles.truncate, styles.handle)}>
                  {person.name}
                </span>
              )}
            </ListRow>
          ))
        )}
      </div>
      <div {...stylex.props(styles.footer)}>
        <Button variant="ghost" onClick={close}>
          Cancel
        </Button>
        <Button
          variant="primary"
          disabled={!picked.length || busy}
          onClick={() => void start()}
        >
          {picked.length > 1 ? "Start group message" : "Start message"}
        </Button>
      </div>
    </ResponsiveDialog>
  );
}

const COLORS =
  "color, background-color, border-color, outline-color, text-decoration-color, fill, stroke";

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
  picked: { display: "flex", flexWrap: "wrap", gap: space.s6 },
  /** A picked person: a chip that removes them. */
  chip: {
    display: "flex",
    width: "auto",
    minWidth: 0,
    alignItems: "center",
    gap: space.s6,
    textAlign: "left",
    borderRadius: radius.md,
    ["cornerShape"]: corner.squircle,
    backgroundColor: {
      default: color.hover,
      ":hover": { default: color.hover, [media.hover]: color.pressed },
    },
    paddingTop: space.s2,
    paddingBottom: space.s2,
    paddingRight: space.s6,
    paddingLeft: space.s2,
    fontSize: text.label,
    color: color.fg,
    minHeight: { default: null, [media.phone]: controlHeight.touch },
    transitionProperty: COLORS,
    transitionDuration: motion.micro,
    transitionTimingFunction: motion.ease,
  },
  faint: { color: color.faint },
  list: {
    marginInline: `calc(-1 * ${space.s8})`,
    display: "flex",
    maxHeight: channelScale.dialogListMaxHeight,
    minHeight: 0,
    flexDirection: "column",
    overflowY: "auto",
  },
  none: {
    margin: 0,
    paddingInline: space.s8,
    paddingBlock: space.s16,
    fontSize: text.body,
    color: color.faint,
  },
  person: {
    display: "flex",
    width: "100%",
    minWidth: 0,
    alignItems: "center",
    gap: space.s12,
    textAlign: "left",
    borderRadius: radius.lg,
    ["cornerShape"]: corner.squircle,
    paddingInline: space.s8,
    paddingBlock: space.s6,
    minHeight: { default: null, [media.phone]: controlHeight.touch },
    backgroundColor: {
      default: null,
      ":hover": { default: null, [media.hover]: color.hover },
    },
    opacity: { default: null, ":disabled": channelScale.pendingOpacity },
    transitionProperty: COLORS,
    transitionDuration: motion.micro,
    transitionTimingFunction: motion.ease,
  },
  shrink0: { flexShrink: 0 },
  truncate: {
    minWidth: 0,
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
  },
  name: { fontSize: text.body, color: color.fg },
  handle: {
    fontSize: text.meta,
    fontWeight: weight.regular,
    color: color.faint,
  },
});
