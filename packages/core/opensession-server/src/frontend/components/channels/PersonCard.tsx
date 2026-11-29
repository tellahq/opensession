import { useState } from "react";
import { useNavigation } from "../../hooks/useNavigation";
import { fetchPerson, type SlackPerson } from "../../lib/api/slack-channels";
import { startConversation } from "../../lib/channel-open";
import { errorMessage } from "../../lib/error-message";
import { localTime, timeDifference, viewerOffset } from "../../lib/person-time";
import { useSlackConversations } from "../../lib/slack-conversations";
import { Button } from "../../ui/button";
import { cn } from "../../ui/cn";
import { Popover } from "../../ui/popover";
import { LoadingState } from "../../ui/state";
import { IconClock, IconMessage } from "../icons";
import { UserAvatar } from "../UserAvatar";

const CLOCK_GLYPH = <IconClock size={20} className="shrink-0 text-faint" />;
const MESSAGE_GLYPH = <IconMessage size={20} />;

/**
 * Slack's profile card: click a person's name or picture in a message to see
 * who they are, whether they are around, their status and their local time,
 * with a way into your direct messages with them.
 */
export function PersonPopover({
  userId,
  name,
  avatarUrl,
  trigger,
  children,
}: {
  userId: string;
  name: string;
  avatarUrl?: string;
  /** The element that opens the card (a ListRow). */
  trigger: React.ReactElement;
  children: React.ReactNode;
}) {
  const [person, setPerson] = useState<SlackPerson | null>(null);
  const [error, setError] = useState<string | null>(null);
  const load = () => {
    setError(null);
    fetchPerson(userId)
      .then(setPerson)
      .catch((e) => setError(errorMessage(e, "Couldn't load this profile")));
  };
  return (
    <Popover.Root
      onOpenChange={(open) => {
        if (open) load();
      }}
    >
      <Popover.Trigger render={trigger} aria-label={`${name}'s profile`}>
        {children}
      </Popover.Trigger>
      <Popover.Popup
        side="bottom"
        align="start"
        aria-label={`${name}'s profile`}
        className="w-80 max-w-[calc(100vw-24px)] p-4"
      >
        <PersonCardBody
          name={name}
          avatarUrl={avatarUrl}
          person={person?.id === userId ? person : null}
          error={error}
        />
      </Popover.Popup>
    </Popover.Root>
  );
}

function PersonCardBody({
  name,
  avatarUrl,
  person,
  error,
}: {
  name: string;
  avatarUrl?: string;
  person: SlackPerson | null;
  error: string | null;
}) {
  const navigation = useNavigation();
  const { payload } = useSlackConversations();
  const dm = person
    ? payload?.conversations.find(
        (c) => c.kind === "dm" && c.userId === person.id,
      )
    : undefined;
  const time = person?.tz ? localTime(person.tz) : undefined;
  const difference =
    person?.tzOffset !== undefined
      ? timeDifference(person.tzOffset, viewerOffset())
      : "";
  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-center gap-3">
        <UserAvatar
          name={person?.name ?? name}
          image={person?.avatarUrl ?? avatarUrl}
          size={56}
          className="shrink-0 rounded-lg"
        />
        <div className="flex min-w-0 flex-col">
          <span className="truncate text-item-title font-bold text-fg">
            {person?.name ?? name}
          </span>
          {person?.displayName && (
            <span className="truncate text-meta text-dim">
              @{person.displayName}
            </span>
          )}
          {person?.title && (
            <span className="truncate text-label text-dim">{person.title}</span>
          )}
        </div>
      </div>
      {error ? (
        <p className="text-label text-dim">{error}</p>
      ) : !person ? (
        <LoadingState className="py-2" />
      ) : (
        <>
          {person.deleted ? (
            <p className="text-label text-dim">Deactivated</p>
          ) : (
            person.presence && (
              <span className="flex items-center gap-2 text-label text-fg">
                <span aria-hidden className="flex w-5 shrink-0 justify-center">
                  <span
                    className={cn(
                      "size-2.5 rounded-full",
                      person.presence === "active"
                        ? "bg-green"
                        : "border-2 border-faint",
                    )}
                  />
                </span>
                {person.presence === "active" ? "Active" : "Away"}
              </span>
            )
          )}
          {(person.statusText || person.statusEmoji) && (
            <span className="flex min-w-0 items-center gap-2 text-label text-fg">
              {person.statusEmoji &&
                (person.statusEmoji.startsWith("http") ? (
                  <img
                    src={person.statusEmoji}
                    alt=""
                    className="size-5 shrink-0"
                  />
                ) : (
                  <span aria-hidden className="w-5 shrink-0 text-center">
                    {person.statusEmoji}
                  </span>
                ))}
              <span className="min-w-0 break-words">{person.statusText}</span>
            </span>
          )}
          {time && (
            <span className="flex items-center gap-2 text-label text-dim">
              {CLOCK_GLYPH}
              <span>
                {time} local time
                {difference && ` · ${difference}`}
              </span>
            </span>
          )}
          {!person.isBot && !person.deleted && (
            <Button
              variant="default"
              icon={MESSAGE_GLYPH}
              onClick={() => {
                if (dm) {
                  navigation.openChannels(dm.id);
                  return;
                }
                void startConversation([person.id]).then(
                  (id) => id && navigation.openChannels(id),
                );
              }}
            >
              Message
            </Button>
          )}
        </>
      )}
    </div>
  );
}
