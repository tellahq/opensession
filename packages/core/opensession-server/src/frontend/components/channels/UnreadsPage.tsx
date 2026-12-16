import { useEffect, useEffectEvent, useRef, useState } from "react";
import type { Route } from "../../lib/app-route";
import {
  fetchMessages,
  markRead,
  type Conversation,
} from "../../lib/api/slack-channels";
import { useHiddenChannels } from "../../lib/channel-sections";
import { jumpKey, requestJump } from "../../lib/channel-jump";
import { setReadMark } from "../../lib/channel-read-marks";
import {
  stepUnread,
  unreadConversations,
  unreadMessages,
  type UnreadSlice,
} from "../../lib/channel-unreads-model";
import { errorMessage } from "../../lib/error-message";
import {
  conversationLabel,
  markConversationSeen,
  useSlackConversations,
} from "../../lib/slack-conversations";
import { Button } from "../../ui/button";
import * as stylex from "@stylexjs/stylex";
import { channelPage, channelState } from "../../lib/channel-page";
import { focusStyles } from "../../ui/focus-styles";
import { classString } from "../../ui/sx";
import {
  color,
  controlHeight,
  corner,
  media,
  motion,
  radius,
  space,
  text,
} from "../../ui/tokens.stylex";
import { ListRow } from "../../ui/list-row";
import { Page } from "../../ui/page";
import { EmptyState, InlineAlert, ListSkeleton } from "../../ui/state";
import { toast } from "../../ui/toast";
import { IconInbox } from "../icons";
import { ChannelMessageRow } from "./ChannelMessageRow";
import { ConversationGlyph } from "./ConversationList";

type Navigate = (route: Route, opts?: { replace?: boolean }) => void;

const INBOX_GLYPH = <IconInbox size={22} />;
/** Conversations loaded at the same time, to stay inside Slack's limits. */
const CONCURRENCY = 3;

type Loaded = UnreadSlice | { error: string };

/**
 * Unreads, as in Slack: every unread conversation with its new messages
 * inline, newest conversation first. Mark one read, or all of them, without
 * opening each. J and K move between conversations, Esc marks the current
 * one read, Shift+Esc marks everything read.
 */
export function UnreadsPage({ navigate }: { navigate: Navigate }) {
  const { payload, error } = useSlackConversations(true);
  const hidden = useHiddenChannels();
  // Marked read on this page: gone at once, ahead of the next poll.
  const [done, setDone] = useState<ReadonlySet<string>>(new Set());
  const [loaded, setLoaded] = useState<ReadonlyMap<string, Loaded>>(new Map());
  const [current, setCurrent] = useState<string>();
  const listRef = useRef<HTMLDivElement>(null);

  const shown = unreadConversations(
    payload?.conversations ?? [],
    hidden,
  ).filter((c) => !done.has(c.id));
  const ids = shown.map((c) => c.id);
  const missing = shown.filter((c) => !loaded.has(c.id));
  const missingKey = missing.map((c) => c.id).join(",");

  const load = useEffectEvent(() => {
    const queue: Conversation[] = [...missing];
    let alive = true;
    const next = () => {
      const conversation = queue.shift();
      if (!conversation || !alive) return;
      void fetchMessages(conversation.id, { read: true })
        .then(
          (page): Loaded =>
            unreadMessages(
              page.messages,
              page.lastRead,
              conversation.unreadCount,
            ),
          (e): Loaded => ({
            error: errorMessage(e, "Couldn't load messages"),
          }),
        )
        .then((result) => {
          if (!alive) return;
          setLoaded((prev) => new Map(prev).set(conversation.id, result));
          next();
        });
    };
    for (let i = 0; i < CONCURRENCY; i++) next();
    return () => {
      alive = false;
    };
  });
  useEffect(() => {
    if (!missingKey) return;
    // Only a new set of conversations to fetch starts a round.
    return load();
  }, [missingKey]);

  function open(id: string, ts?: string) {
    if (ts) requestJump(jumpKey(id), ts);
    navigate({ view: "channels", id });
  }

  async function markOneRead(id: string): Promise<boolean> {
    const slice = loaded.get(id);
    const newest =
      slice && "messages" in slice ? slice.messages.at(-1)?.ts : undefined;
    const conversation = shown.find((c) => c.id === id);
    const ts = newest ?? conversation?.latestTs;
    if (!ts) return false;
    const ok = await markRead(id, ts)
      .then(() => true)
      .catch((e) => {
        toast(errorMessage(e, "Couldn't mark it read"), { variant: "error" });
        return false;
      });
    if (!ok) return false;
    setReadMark(id, ts);
    markConversationSeen(id);
    setDone((prev) => new Set(prev).add(id));
    return true;
  }

  function markCurrentRead() {
    const id = current && ids.includes(current) ? current : ids[0];
    if (!id) return;
    const after = ids[ids.indexOf(id) + 1] ?? ids[ids.indexOf(id) - 1];
    void markOneRead(id).then((ok) => ok && setCurrent(after));
  }

  async function markAllRead() {
    const results = await Promise.all(ids.map((id) => markOneRead(id)));
    const count = results.filter(Boolean).length;
    if (count)
      toast(
        `Marked ${count} ${count === 1 ? "conversation" : "conversations"} read`,
      );
  }

  const onKey = useEffectEvent((event: KeyboardEvent) => {
    if (event.metaKey || event.ctrlKey || event.altKey) return;
    const target = event.target;
    if (
      target instanceof HTMLElement &&
      (target.isContentEditable ||
        /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName))
    )
      return;
    if (document.querySelector("[role=dialog],[role=menu]")) return;
    if (event.key === "j" || event.key === "k") {
      event.preventDefault();
      const next = stepUnread(ids, current, event.key === "j" ? 1 : -1);
      setCurrent(next);
      listRef.current
        ?.querySelector(`[data-unread="${next}"]`)
        ?.scrollIntoView({ block: "nearest", behavior: "smooth" });
    } else if (event.key === "Escape") {
      event.preventDefault();
      if (event.shiftKey) void markAllRead();
      else markCurrentRead();
    }
  });
  useEffect(() => {
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  return (
    <Page
      title="Unreads"
      count={ids.length || null}
      action={
        ids.length > 0 && (
          <Button size="sm" variant="ghost" onClick={() => void markAllRead()}>
            Mark all read
          </Button>
        )
      }
    >
      {!payload && !error ? (
        <ListSkeleton
          variant="bare"
          placement="page"
          lines={2}
          rows={6}
          label="Loading unreads"
        />
      ) : error && !payload ? (
        <InlineAlert appearance="plain">{error}</InlineAlert>
      ) : !shown.length ? (
        <EmptyState placement="page" icon={INBOX_GLYPH} title="All caught up">
          New messages in your channels and direct messages show here.
        </EmptyState>
      ) : (
        <div ref={listRef} {...stylex.props(channelPage.groups)}>
          {shown.map((conversation) => {
            const { label } = conversationLabel(
              payload?.conversations,
              conversation.id,
            );
            const slice = loaded.get(conversation.id);
            const isCurrent = conversation.id === current;
            const count =
              slice && "messages" in slice
                ? slice.messages.length + slice.more
                : conversation.unreadCount;
            return (
              <section
                key={conversation.id}
                data-unread={conversation.id}
                aria-label={`Unread in ${label}`}
                aria-current={isCurrent ? "true" : undefined}
                {...stylex.props(channelPage.group)}
              >
                <div {...stylex.props(styles.headRow)}>
                  <ListRow
                    onClick={() => open(conversation.id)}
                    variant="bare"
                    xstyle={[
                      channelPage.groupHead,
                      isCurrent && channelPage.groupHeadCurrent,
                      focusStyles.ringInset,
                    ]}
                  >
                    <ConversationGlyph conversation={conversation} size={20} />
                    <span {...stylex.props(channelPage.groupTitle)}>
                      {label}
                    </span>
                    {!!count && (
                      <span
                        {...stylex.props(channelPage.groupMeta, styles.shrink0)}
                      >
                        {count} new
                      </span>
                    )}
                  </ListRow>
                  <span {...stylex.props(styles.spacer)} />
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => void markOneRead(conversation.id)}
                  >
                    Mark as read
                  </Button>
                </div>
                <div {...stylex.props(channelPage.card)}>
                  {!slice ? (
                    <ListSkeleton
                      variant="bare"
                      lines={2}
                      rows={2}
                      label="Loading messages"
                    />
                  ) : "error" in slice ? (
                    <InlineAlert
                      appearance="plain"
                      xstyle={channelState.inCard}
                    >
                      {slice.error}
                    </InlineAlert>
                  ) : (
                    <>
                      {slice.more > 0 && (
                        <ListRow
                          onClick={() => open(conversation.id)}
                          variant="bare"
                          xstyle={[styles.earlier, focusStyles.ringInset]}
                        >
                          {slice.more} earlier new{" "}
                          {slice.more === 1 ? "message" : "messages"}
                        </ListRow>
                      )}
                      {slice.messages.map((message, index) => (
                        <ChannelMessageRow
                          key={message.ts}
                          channelId={conversation.id}
                          message={message}
                          head={
                            index === 0 ||
                            slice.messages[index - 1]!.userName !==
                              message.userName
                          }
                          className={classString(channelPage.cardRow)}
                          onJump={() => open(conversation.id, message.ts)}
                        />
                      ))}
                    </>
                  )}
                </div>
              </section>
            );
          })}
        </div>
      )}
    </Page>
  );
}

const styles = stylex.create({
  headRow: { display: "flex", alignItems: "center", gap: space.s8 },
  shrink0: { flexShrink: 0 },
  spacer: { flex: "1 1 0%" },
  /** The messages before the ones shown: opens the conversation at them. */
  earlier: {
    display: "flex",
    width: "100%",
    minWidth: 0,
    alignItems: "flex-start",
    textAlign: "left",
    borderRadius: radius.control,
    ["cornerShape"]: corner.squircle,
    paddingInline: space.s16,
    paddingBlock: space.s8,
    minHeight: { default: null, [media.phone]: controlHeight.touch },
    fontSize: text.label,
    color: color.link,
    backgroundColor: {
      default: null,
      ":hover": { default: null, [media.hover]: color.hover },
    },
    transitionProperty:
      "color, background-color, border-color, outline-color, text-decoration-color, fill, stroke",
    transitionDuration: motion.micro,
    transitionTimingFunction: motion.ease,
  },
});
