import * as stylex from "@stylexjs/stylex";
import { useEffect, useState } from "react";
import { rankChannels, type BrowseChannel } from "../../../shared/slack-browse";
import { fetchBrowseChannels } from "../../lib/api/slack-channels";
import { errorMessage } from "../../lib/error-message";
import { useSlackConversations } from "../../lib/slack-conversations";
import { focusStyles } from "../../ui/focus-styles";
import { ListRow } from "../../ui/list-row";
import { EmptyState, InlineAlert, ListSkeleton } from "../../ui/state";
import { classString } from "../../ui/sx";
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
import { IconHash, IconLock } from "../icons";

const SHOWN = 30;

/**
 * Search's Channels tab, as Slack's: the public channels whose name or
 * description matches the words, and the private ones you are in by name.
 * One opens the channel, joined or not.
 */
export function ChannelSearchResults({
  words,
  onOpen,
}: {
  words: string;
  onOpen: (channelId: string) => void;
}) {
  const [channels, setChannels] = useState<BrowseChannel[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);
  const { payload } = useSlackConversations();
  useEffect(() => {
    let alive = true;
    setError(null);
    void fetchBrowseChannels()
      .then((body) => alive && setChannels(body.channels))
      .catch((e) => {
        if (alive) setError(errorMessage(e, "Couldn't load the channel list"));
      });
    return () => {
      alive = false;
    };
  }, [reloadKey]);
  if (error && !channels)
    return (
      <InlineAlert
        appearance="plain"
        onRetry={() => setReloadKey((key) => key + 1)}
      >
        {error}
      </InlineAlert>
    );
  if (!channels)
    return <ListSkeleton rows={4} variant="bare" label="Loading channels" />;
  // Slack's directory lists public channels only: the private ones come
  // from your own conversations.
  const privates = new Set<string>();
  const mine: BrowseChannel[] = (payload?.conversations ?? [])
    .filter((c) => c.kind === "private")
    .map((c) => {
      privates.add(c.id);
      return {
        id: c.id,
        name: c.name,
        purpose: "",
        memberCount: 0,
        member: true,
      };
    });
  const shown = words.trim() ? rankChannels([...channels, ...mine], words) : [];
  if (!shown.length)
    return (
      <EmptyState icon={HASH_GLYPH} title="No channels">
        No channel's name or description matches those words.
      </EmptyState>
    );
  return (
    <div {...stylex.props(styles.list)}>
      {shown.slice(0, SHOWN).map((channel) => {
        const isPrivate = privates.has(channel.id);
        const meta = [
          isPrivate
            ? "Private"
            : channel.memberCount === 1
              ? "1 member"
              : `${channel.memberCount} members`,
          channel.member && !isPrivate ? "Joined" : "",
          channel.purpose,
        ].filter(Boolean);
        return (
          <ListRow
            key={channel.id}
            variant="bare"
            aria-label={`${isPrivate ? "Private channel" : "#"}${isPrivate ? ` ${channel.name}` : channel.name}`}
            xstyle={[styles.row, focusStyles.ringInset]}
            onClick={() => onOpen(channel.id)}
          >
            {isPrivate ? LOCK_ROW : HASH_ROW}
            <span {...stylex.props(styles.names)}>
              <span {...stylex.props(styles.truncate, styles.name)}>
                {channel.name}
              </span>
              <span {...stylex.props(styles.truncate, styles.meta)}>
                {meta.join(" · ")}
              </span>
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
    alignItems: "flex-start",
    gap: space.s10,
    textAlign: "left",
    minHeight: { default: null, [media.phone]: controlHeight.touch },
    paddingInline: space.s8,
    paddingBlock: space.s8,
    borderRadius: radius.control,
    ["cornerShape"]: corner.squircle,
    backgroundColor: {
      default: null,
      ":hover": { default: null, [media.hover]: color.hover },
    },
  },
  glyph: { marginTop: space.s2, flexShrink: 0, color: color.faint },
  names: { display: "flex", minWidth: 0, flexDirection: "column" },
  truncate: {
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
  },
  name: { fontSize: text.body, fontWeight: weight.medium, color: color.fg },
  meta: { fontSize: text.meta, fontWeight: weight.regular, color: color.dim },
});

const HASH_GLYPH = <IconHash size={22} />;
const HASH_ROW = <IconHash size={20} className={classString(styles.glyph)} />;
const LOCK_ROW = <IconLock size={20} className={classString(styles.glyph)} />;
