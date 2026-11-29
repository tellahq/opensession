import { useEffect, useState } from "react";
import type { SlackMentionUser } from "../../../shared/slack-mentions";
import { useIsPhone } from "../../hooks/useIsPhone";
import { fetchSlackUsers } from "../../lib/api/shipped-changes";
import { startConversation } from "../../lib/channel-open";
import { pickCandidates } from "../../lib/new-message-model";
import { Button } from "../../ui/button";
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
      modalClassName="flex w-120 max-w-full flex-col gap-3 p-5"
      sheetClassName="flex flex-col gap-3 px-5 pb-5"
    >
      <div className="flex items-center gap-2">
        <h2 className="m-0 flex-1 text-dialog-title font-bold text-fg">
          New message
        </h2>
        <Button
          variant="ghost"
          size="md"
          icon={CLOSE_GLYPH}
          aria-label="Close"
          onClick={close}
        />
      </div>
      {!!picked.length && (
        <div className="flex flex-wrap gap-1.5" aria-label="To">
          {picked.map((person) => (
            <ListRow
              key={person.id}
              aria-label={`Remove ${person.realName || person.name}`}
              onClick={() =>
                setPicked(picked.filter((p) => p.id !== person.id))
              }
              className="min-h-0 w-auto items-center gap-1.5 rounded-md bg-hover py-0.5 pr-1.5 pl-0.5 text-label text-fg hover:bg-pressed phone:min-h-11"
            >
              <UserAvatar
                name={person.realName || person.name}
                image={person.image}
                size={20}
                className="rounded-sm"
              />
              {person.realName || person.name}
              <span className="text-faint">{REMOVE_GLYPH}</span>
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
      <div className="-mx-2 flex max-h-90 min-h-0 flex-col overflow-y-auto">
        {people === null ? (
          <LoadingState className="py-8" />
        ) : !candidates.length ? (
          <p className="m-0 px-2 py-4 text-body text-faint">
            {query ? "No one by that name" : "Everyone's picked"}
          </p>
        ) : (
          candidates.map((person) => (
            <ListRow
              key={person.id}
              disabled={full}
              onClick={() => pick(person)}
              className="items-center gap-3 rounded-lg px-2 py-1.5 hover:bg-hover phone:min-h-11"
            >
              <UserAvatar
                name={person.realName || person.name}
                image={person.image}
                size={32}
                className="shrink-0 rounded-md"
              />
              <span className="min-w-0 truncate text-body text-fg">
                {person.realName || person.name}
              </span>
              {person.realName && (
                <span className="min-w-0 truncate text-meta text-faint">
                  {person.name}
                </span>
              )}
            </ListRow>
          ))
        )}
      </div>
      <div className="flex justify-end gap-2">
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
