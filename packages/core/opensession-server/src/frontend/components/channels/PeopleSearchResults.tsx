import * as stylex from "@stylexjs/stylex";
import { useEffect, useState } from "react";
import type { SlackMentionUser } from "../../../shared/slack-mentions";
import { fetchSlackUsers } from "../../lib/api/shipped-changes";
import { startConversation } from "../../lib/channel-open";
import { pickCandidates } from "../../lib/new-message-model";
import { usePeopleStatus } from "../../hooks/usePeopleStatus";
import { channelScale } from "../../lib/channels.stylex";
import { Dot } from "../../ui/status";
import { focusStyles } from "../../ui/focus-styles";
import { ListRow } from "../../ui/list-row";
import { EmptyState, ListSkeleton } from "../../ui/state";
import {
  color,
  controlHeight,
  corner,
  media,
  radius,
  space,
  text,
  weight,
} from "../../ui/tokens.stylex";
import { IconUser } from "../icons";
import { UserAvatar } from "../UserAvatar";

const PERSON_GLYPH = <IconUser size={22} />;
const NONE = new Set<string>();

/**
 * Search's People tab, as Slack's: the people whose names match the words,
 * names that start with them first. One opens your direct message with them.
 */
export function PeopleSearchResults({
  words,
  onOpen,
}: {
  words: string;
  onOpen: (channelId: string) => void;
}) {
  const [people, setPeople] = useState<SlackMentionUser[] | null>(null);
  useEffect(() => {
    void fetchSlackUsers().then(setPeople);
  }, []);
  const matches =
    people && words.trim() ? pickCandidates(people, words, NONE, 50) : [];
  // Presence and status for the first screenful, as Slack shows them.
  const statuses = usePeopleStatus(matches.slice(0, 20).map((p) => p.id));
  if (!people) return <ListSkeleton rows={4} variant="bare" label="Loading" />;
  if (!matches.length)
    return (
      <EmptyState icon={PERSON_GLYPH} title="No people">
        No one's name matches those words.
      </EmptyState>
    );
  return (
    <div {...stylex.props(styles.list)}>
      {matches.map((person) => {
        const status = statuses.get(person.id);
        const handle =
          person.realName && person.realName !== person.name
            ? `@${person.name}`
            : "";
        const said = [status?.statusEmoji, status?.statusText]
          .filter(Boolean)
          .join(" ");
        const meta = [handle, said].filter(Boolean).join(" · ");
        return (
          <ListRow
            key={person.id}
            variant="bare"
            aria-label={`Message ${person.realName || person.name}${status?.presence === "away" ? ", away" : ""}`}
            xstyle={[styles.row, focusStyles.ringInset]}
            onClick={async () => {
              const id = await startConversation([person.id]);
              if (id) onOpen(id);
            }}
          >
            <span {...stylex.props(styles.avatar)}>
              <UserAvatar
                name={person.realName || person.name}
                image={person.image}
                size={32}
                style={{ borderRadius: radius.sm }}
              />
              {status?.presence && (
                <Dot
                  size="sm"
                  tone={status.presence === "active" ? "green" : "faint"}
                  hollow={status.presence !== "active"}
                  xstyle={styles.presence}
                />
              )}
            </span>
            <span {...stylex.props(styles.names)}>
              <span {...stylex.props(styles.truncate, styles.name)}>
                {person.realName || person.name}
              </span>
              {meta && (
                <span {...stylex.props(styles.truncate, styles.handle)}>
                  {meta}
                </span>
              )}
            </span>
          </ListRow>
        );
      })}
    </div>
  );
}

const styles = stylex.create({
  list: {
    display: "flex",
    flexDirection: "column",
    gap: space.s2,
    paddingTop: space.s8,
  },
  row: {
    display: "flex",
    alignItems: "center",
    gap: space.s12,
    textAlign: "left",
    minHeight: {
      default: controlHeight.lg,
      [media.phone]: controlHeight.touch,
    },
    paddingInline: space.s8,
    paddingBlock: space.s6,
    borderRadius: radius.control,
    ["cornerShape"]: corner.squircle,
    backgroundColor: {
      default: null,
      ":hover": { default: null, [media.hover]: color.hover },
    },
  },
  names: { display: "flex", minWidth: 0, flexDirection: "column" },
  avatar: { position: "relative", display: "flex", flexShrink: 0 },
  /** Whether they are around, on the picture's corner. */
  presence: {
    position: "absolute",
    right: channelScale.presenceBleed,
    bottom: channelScale.presenceBleed,
    boxShadow: channelScale.presenceRingPage,
  },
  truncate: {
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
  },
  name: { fontSize: text.body, fontWeight: weight.medium, color: color.fg },
  handle: { fontSize: text.meta, fontWeight: weight.regular, color: color.dim },
});
