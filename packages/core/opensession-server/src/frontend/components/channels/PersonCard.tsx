import { useState } from "react";
import { useNavigation } from "../../hooks/useNavigation";
import { fetchPerson, type SlackPerson } from "../../lib/api/slack-channels";
import { startConversation } from "../../lib/channel-open";
import { errorMessage } from "../../lib/error-message";
import { localTime, timeDifference, viewerOffset } from "../../lib/person-time";
import { useSlackConversations } from "../../lib/slack-conversations";
import * as stylex from "@stylexjs/stylex";
import { channelState } from "../../lib/channel-page";
import { Button } from "../../ui/button";
import { classString } from "../../ui/sx";
import { color, radius, space, text, weight } from "../../ui/tokens.stylex";
import { channelScale } from "../../lib/channels.stylex";
import { Dot } from "../../ui/status";
import { Popover } from "../../ui/popover";
import { LoadingState } from "../../ui/state";
import { IconClock, IconMessage } from "../icons";
import { UserAvatar } from "../UserAvatar";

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
        xstyle={styles.popup}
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
    <div {...stylex.props(styles.body)}>
      <div {...stylex.props(styles.head)}>
        <UserAvatar
          name={person?.name ?? name}
          image={person?.avatarUrl ?? avatarUrl}
          size={56}
          className={classString(styles.shrink0)}
          style={{ borderRadius: radius.lg }}
        />
        <div {...stylex.props(styles.names)}>
          <span {...stylex.props(styles.truncate, styles.name)}>
            {person?.name ?? name}
          </span>
          {person?.displayName && (
            <span {...stylex.props(styles.truncate, styles.handle)}>
              @{person.displayName}
            </span>
          )}
          {person?.title && (
            <span {...stylex.props(styles.truncate, styles.line, styles.dim)}>
              {person.title}
            </span>
          )}
        </div>
      </div>
      {error ? (
        <p {...stylex.props(styles.note)}>{error}</p>
      ) : !person ? (
        <LoadingState xstyle={channelState.pad8} />
      ) : (
        <>
          {person.deleted ? (
            <p {...stylex.props(styles.note)}>Deactivated</p>
          ) : (
            person.presence && (
              <span {...stylex.props(styles.fact)}>
                <span
                  aria-hidden
                  {...stylex.props(styles.slot, styles.slotCenter)}
                >
                  <Dot
                    size="badge"
                    tone={person.presence === "active" ? "green" : "faint"}
                    hollow={person.presence !== "active"}
                  />
                </span>
                {person.presence === "active" ? "Active" : "Away"}
              </span>
            )
          )}
          {(person.statusText || person.statusEmoji) && (
            <span {...stylex.props(styles.fact, styles.shrinkable)}>
              {person.statusEmoji &&
                (person.statusEmoji.startsWith("http") ? (
                  <img
                    src={person.statusEmoji}
                    alt=""
                    {...stylex.props(styles.slot, styles.statusImage)}
                  />
                ) : (
                  <span
                    aria-hidden
                    {...stylex.props(styles.slot, styles.textCenter)}
                  >
                    {person.statusEmoji}
                  </span>
                ))}
              <span {...stylex.props(styles.statusText)}>
                {person.statusText}
              </span>
            </span>
          )}
          {time && (
            <span {...stylex.props(styles.fact, styles.dim)}>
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

const styles = stylex.create({
  popup: {
    width: channelScale.personCardWidth,
    maxWidth: channelScale.personCardMaxWidth,
    padding: space.s16,
  },
  body: { display: "flex", flexDirection: "column", gap: space.s12 },
  head: { display: "flex", alignItems: "center", gap: space.s12 },
  shrink0: { flexShrink: 0 },
  names: { display: "flex", minWidth: 0, flexDirection: "column" },
  truncate: {
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
  },
  name: { fontSize: text.itemTitle, fontWeight: weight.bold, color: color.fg },
  handle: { fontSize: text.meta, fontWeight: weight.regular, color: color.dim },
  line: { fontSize: text.label },
  dim: { color: color.dim },
  /** A `<p>` that keeps its default margins, as it always has. */
  note: {
    fontSize: text.label,
    color: color.dim,
  },
  /** A fact about the person: a glyph in a 20px slot, then words. */
  fact: {
    display: "flex",
    alignItems: "center",
    gap: space.s8,
    fontSize: text.label,
    color: color.fg,
  },
  shrinkable: { minWidth: 0 },
  slot: { width: space.s20, flexShrink: 0 },
  slotCenter: { display: "flex", justifyContent: "center" },
  statusImage: { height: space.s20 },
  textCenter: { textAlign: "center" },
  statusText: { minWidth: 0, overflowWrap: "break-word" },
  clock: { display: "flex", flexShrink: 0, color: color.faint },
});

const CLOCK_GLYPH = (
  <span {...stylex.props(styles.clock)}>
    <IconClock size={20} />
  </span>
);
