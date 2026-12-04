import * as stylex from "@stylexjs/stylex";
import { channelPage } from "../../lib/channel-page";
import { focusStyles } from "../../ui/focus-styles";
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
import { channelScale } from "../../lib/channels.stylex";
import { useEffect, useEffectEvent, useState } from "react";
import type { Route } from "../../lib/app-route";
import {
  fetchThreads,
  postMessage,
  setReaction,
  type ChannelMessage,
  type ThreadSummary,
} from "../../lib/api/slack-channels";
import {
  peopleLine,
  toggledReactions,
  type ReactionLook,
} from "../../lib/channel-messages";
import { errorMessage } from "../../lib/error-message";
import {
  conversationLabel,
  useSlackConversations,
} from "../../lib/slack-conversations";
import { ListRow } from "../../ui/list-row";
import { Page } from "../../ui/page";
import { EmptyState, InlineAlert, ListSkeleton } from "../../ui/state";
import { toast } from "../../ui/toast";
import { IconMessage } from "../icons";
import { ChannelComposer } from "./ChannelComposer";
import { ChannelMessageRow } from "./ChannelMessageRow";
import { ConversationGlyph } from "./ConversationList";

type Navigate = (route: Route, opts?: { replace?: boolean }) => void;

const POLL_MS = 60_000;

// A row's hover wash takes the card's corner less the card's 4px of air, so
// the two stay concentric.
const ROW_IN_CARD = classString(channelPage.cardRow);

function ThreadCard({
  thread,
  label,
  conversation,
  onOpen,
  onReact,
  onReplied,
}: {
  thread: ThreadSummary;
  label: string;
  conversation: Parameters<typeof ConversationGlyph>[0]["conversation"];
  onOpen: () => void;
  onReact: (message: ChannelMessage, name: string, look?: ReactionLook) => void;
  onReplied: () => void;
}) {
  const hidden = thread.replyCount - thread.latest.length;
  const people = peopleLine([
    thread.parent.userName,
    ...(thread.parent.replyUsers ?? []).map((user) => user.name),
    ...thread.latest.map((reply) => reply.userName),
  ]);
  const direct = conversation.kind === "dm" || conversation.kind === "group";
  return (
    <section
      aria-label={`Thread in ${label}`}
      {...stylex.props(channelPage.group)}
    >
      {/* The conversation it is in, on the message text's left edge. */}
      <ListRow
        onClick={onOpen}
        variant="bare"
        xstyle={[channelPage.groupHead, channelPage.hug, focusStyles.ringInset]}
      >
        <ConversationGlyph conversation={conversation} size={20} />
        <span {...stylex.props(styles.names)}>
          <span {...stylex.props(channelPage.groupTitle)}>{label}</span>
          {people && (
            <span
              {...stylex.props(channelPage.truncate, channelPage.groupMeta)}
            >
              {people}
            </span>
          )}
        </span>
      </ListRow>
      <div {...stylex.props(channelPage.card)}>
        <ChannelMessageRow
          channelId={thread.channelId}
          message={thread.parent}
          head
          className={ROW_IN_CARD}
          onReact={(name, emoji) => onReact(thread.parent, name, emoji)}
        />
        {hidden > 0 && (
          <ListRow
            onClick={onOpen}
            variant="bare"
            xstyle={[styles.more, focusStyles.ringInset]}
          >
            Show {hidden} more {hidden === 1 ? "reply" : "replies"}
          </ListRow>
        )}
        {thread.latest.map((reply) => (
          <ChannelMessageRow
            key={reply.ts}
            channelId={thread.channelId}
            message={reply}
            head
            className={ROW_IN_CARD}
            onReact={(name, emoji) => onReact(reply, name, emoji)}
          />
        ))}
        <div {...stylex.props(styles.reply)}>
          <ChannelComposer
            compact
            placeholder="Reply"
            disabled={false}
            draftOf={{ channelId: thread.channelId, thread: thread.parent.ts }}
            broadcastLabel={direct ? undefined : `Also send to ${label}`}
            onSend={(text, broadcast) =>
              postMessage(thread.channelId, text, {
                ts: thread.parent.ts,
                broadcast,
              })
                .then(() => {
                  onReplied();
                  return true;
                })
                .catch((e) => {
                  toast(errorMessage(e, "Couldn't send the reply"), {
                    variant: "error",
                  });
                  return false;
                })
            }
          />
        </div>
      </div>
    </section>
  );
}

/**
 * Threads: every thread you are in, latest activity first, each with its
 * first message, its newest replies and a box to answer in, as Slack's own
 * Threads view has them. The conversation's name opens the thread beside
 * its channel.
 */
export function ThreadsPage({ navigate }: { navigate: Navigate }) {
  const [threads, setThreads] = useState<ThreadSummary[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const { payload } = useSlackConversations();
  const conversations = payload?.conversations;

  function load(fresh = false) {
    return fetchThreads(fresh)
      .then((body) => {
        setThreads(body.threads);
        setError(null);
      })
      .catch((e) => setError(errorMessage(e, "Couldn't load your threads")));
  }

  const poll = useEffectEvent(() => void load());
  useEffect(() => {
    poll();
    const timer = setInterval(poll, POLL_MS);
    return () => clearInterval(timer);
  }, []);

  function updateMessage(
    channelId: string,
    ts: string,
    next: (message: ChannelMessage) => ChannelMessage,
  ) {
    setThreads(
      (current) =>
        current?.map((thread) =>
          thread.channelId !== channelId
            ? thread
            : {
                ...thread,
                parent:
                  thread.parent.ts === ts ? next(thread.parent) : thread.parent,
                latest: thread.latest.map((m) => (m.ts === ts ? next(m) : m)),
              },
        ) ?? null,
    );
  }

  function react(
    channelId: string,
    message: ChannelMessage,
    name: string,
    look?: ReactionLook,
  ) {
    const before = message.reactions ?? [];
    const remove = !!before.find((r) => r.name === name)?.mine;
    updateMessage(channelId, message.ts, (m) => ({
      ...m,
      reactions: toggledReactions(m, name, look),
    }));
    void setReaction(channelId, message.ts, name, remove).catch((e) => {
      updateMessage(channelId, message.ts, (m) => ({
        ...m,
        reactions: before,
      }));
      toast(errorMessage(e, "Couldn't react"), { variant: "error" });
    });
  }

  return (
    <Page title="Threads">
      {threads === null && !error ? (
        <ListSkeleton
          variant="bare"
          placement="page"
          lines={2}
          rows={6}
          label="Loading threads"
        />
      ) : error && !threads?.length ? (
        <InlineAlert appearance="plain" onRetry={() => void load(true)}>
          {error}
        </InlineAlert>
      ) : !threads?.length ? (
        <EmptyState
          placement="page"
          icon={<IconMessage size={22} />}
          title="No threads yet"
        >
          Threads you reply in show here.
        </EmptyState>
      ) : (
        <div {...stylex.props(channelPage.groups, styles.threads)}>
          {threads.map((thread) => {
            const { label, conversation } = conversationLabel(
              conversations,
              thread.channelId,
              { name: thread.channelName, isDirect: thread.isDirect },
            );
            return (
              <ThreadCard
                key={`${thread.channelId}:${thread.parent.ts}`}
                thread={thread}
                label={label}
                conversation={conversation}
                onOpen={() =>
                  navigate({
                    view: "channels",
                    id: thread.channelId,
                    thread: thread.parent.ts,
                  })
                }
                onReact={(message, name, look) =>
                  react(thread.channelId, message, name, look)
                }
                onReplied={() => void load(true)}
              />
            );
          })}
        </div>
      )}
    </Page>
  );
}

const styles = stylex.create({
  names: { display: "flex", minWidth: 0, flexDirection: "column" },
  /** Show the replies between the parent and the latest ones: a link on the
   *  message text's edge. */
  more: {
    display: "flex",
    width: "auto",
    minWidth: 0,
    alignSelf: "flex-start",
    alignItems: "center",
    textAlign: "left",
    marginBlock: space.s2,
    borderRadius: radius.md,
    ["cornerShape"]: corner.squircle,
    paddingTop: space.s4,
    paddingBottom: space.s4,
    paddingRight: space.s8,
    paddingLeft: channelScale.messageText,
    minHeight: { default: null, [media.phone]: controlHeight.touch },
    fontSize: text.meta,
    fontWeight: weight.strong,
    color: color.link,
    textDecoration: {
      default: "none",
      ":hover": { default: "none", [media.hover]: "underline" },
    },
    backgroundColor: {
      default: null,
      ":hover": { default: null, [media.hover]: color.hover },
    },
  },
  reply: {
    paddingInline: space.s12,
    paddingTop: space.s6,
    paddingBottom: space.s8,
  },
  threads: { gap: space.s32 },
});
