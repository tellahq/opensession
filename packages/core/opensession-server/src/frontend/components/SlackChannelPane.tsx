import { BASE_PATH } from "../lib/base";
import React, { useCallback, useEffect, useRef, useState } from "react";
import * as stylex from "@stylexjs/stylex";
import { Button } from "../ui/button";
import { focusStyles } from "../ui/focus-styles";
import { classString, sx } from "../ui/sx";
import {
  color,
  corner,
  geometry,
  leading,
  media,
  radius,
  space,
  stroke,
  text,
  weight,
} from "../ui/tokens.stylex";
import { channelScale } from "../lib/channels.stylex";
import { ListRow } from "../ui/list-row";
import { ReactionChip } from "../ui/reaction-chip";
import { postMessage } from "../lib/api/slack-channels";
import { ChannelComposer } from "./channels/ChannelComposer";
import { errorMessage } from "../lib/error-message";
import { SlackText as MessageText } from "./channels/SlackText";
import { InlineAlert } from "../ui/state";
import { clockOptions } from "../lib/time";

interface MessageReaction {
  name: string;
  count: number;
  /** Unicode char for standard emoji. */
  emoji?: string;
  /** Image URL for custom workspace emoji. */
  url?: string;
}

interface ChannelMessage {
  ts: string;
  userName: string;
  avatarUrl?: string;
  text: string;
  isBot: boolean;
  replyCount?: number;
  reactions?: MessageReaction[];
}

function ReactionPills({ reactions }: { reactions?: MessageReaction[] }) {
  if (!reactions?.length) return null;
  return (
    <div {...stylex.props(styles.reactions)}>
      {reactions.map((r) => (
        // Read-only here: the same chip the channel view lets you toggle.
        <ReactionChip
          key={r.name}
          title={`:${r.name}:`}
          aria-label={`:${r.name}: ${r.count}`}
          disabled
          count={r.count}
          glyph={
            r.url ? (
              <img src={r.url} alt="" {...stylex.props(styles.reactionGlyph)} />
            ) : (
              r.emoji || `:${r.name}:`
            )
          }
        />
      ))}
    </div>
  );
}

function MessageRow({
  m,
  channelId,
  depth = 0,
}: {
  m: ChannelMessage;
  channelId: string;
  depth?: number;
}) {
  const [replies, setReplies] = useState<ChannelMessage[] | null>(null);
  const [expanded, setExpanded] = useState(false);
  const [loadingReplies, setLoadingReplies] = useState(false);

  async function toggleThread() {
    if (expanded) return setExpanded(false);
    setExpanded(true);
    if (replies !== null || loadingReplies) return;
    setLoadingReplies(true);
    await (async () => {
      const res = await fetch(
        `${BASE_PATH}/api/slack/channels/${encodeURIComponent(channelId)}/messages?thread_ts=${encodeURIComponent(m.ts)}&limit=50`,
      );
      const body = await res.json();
      if (res.ok) setReplies(body.messages || []);
    })()
      .catch(async () => {})
      .finally(async () => {
        setLoadingReplies(false);
      });
  }

  const timeOf = (ts: string) => {
    const d = new Date(Number(ts) * 1000);
    const today = new Date().toDateString() === d.toDateString();
    return today
      ? d.toLocaleTimeString([], {
          hour: "numeric",
          minute: "2-digit",
          ...clockOptions(),
        })
      : d.toLocaleDateString([], { month: "short", day: "numeric" }) +
          " " +
          d.toLocaleTimeString([], {
            hour: "numeric",
            minute: "2-digit",
            ...clockOptions(),
          });
  };

  return (
    <div {...stylex.props(styles.message, depth > 0 && styles.reply)}>
      {m.avatarUrl ? (
        <img
          src={m.avatarUrl}
          alt=""
          {...stylex.props(styles.avatar)}
        />
      ) : (
        <span {...stylex.props(styles.avatar, styles.initial)}>
          {m.userName.charAt(0).toUpperCase()}
        </span>
      )}
      <div {...stylex.props(styles.main)}>
        <div {...stylex.props(styles.head)}>
          <span {...stylex.props(styles.name)}>
            {m.userName}
          </span>
          <span {...stylex.props(styles.time)}>{timeOf(m.ts)}</span>
        </div>
        <MessageText text={m.text} />
        <ReactionPills reactions={m.reactions} />
        {depth === 0 && (m.replyCount || 0) > 0 && (
          <ListRow
            variant="bare"
            className={classString(styles.repliesLink, focusStyles.ringInset)}
            onClick={toggleThread}
          >
            {expanded
              ? "Hide thread"
              : `${m.replyCount} repl${m.replyCount === 1 ? "y" : "ies"}`}
          </ListRow>
        )}
        {expanded && (
          <div {...stylex.props(styles.thread)}>
            {loadingReplies ? (
              <div {...stylex.props(styles.threadLoading)}>Loading thread…</div>
            ) : (
              (replies || []).map((r) => (
                <MessageRow key={r.ts} m={r} channelId={channelId} depth={1} />
              ))
            )}
          </div>
        )}
      </div>
    </div>
  );
}

/**
 * The Conversation pane for slack-channel feed workspaces (the Plain-thread
 * sibling): centred timeline, newest page first with "Load earlier"
 * pagination, 20s poll, inline expandable threads, linkified slack markup,
 * and a session-composer-styled box that posts AS THE SIGNED-IN USER via
 * their Slack grant (routes/slack-channels.ts).
 */
export function SlackChannelPane({
  channelId,
  className,
}: {
  channelId: string;
  className?: string;
}) {
  const [messages, setMessages] = useState<ChannelMessage[]>([]);
  const [hasMore, setHasMore] = useState(false);
  const [asUser, setAsUser] = useState(true);
  const [loading, setLoading] = useState(true);
  const [loadingOlder, setLoadingOlder] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const aliveRef = useRef(true);
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const stickBottomRef = useRef(true);
  const lastMarkedRef = useRef("");

  useEffect(() => {
    aliveRef.current = true;
    return () => {
      aliveRef.current = false;
    };
  }, []);

  // Depends on channelId: the poll effect refires when the channel changes.
  const loadNewest = useCallback(async () => {
    await (async () => {
      const res = await fetch(
        `${BASE_PATH}/api/slack/channels/${encodeURIComponent(channelId)}/messages`,
      );
      const body = await res.json();
      if (!res.ok) throw new Error(body.error || `Failed: ${res.status}`);
      if (!aliveRef.current) return;
      setAsUser(!!body.asUser);
      setHasMore((prev) => prev || !!body.hasMore);
      setMessages((prev) => {
        const incoming: ChannelMessage[] = body.messages || [];
        if (!prev.length) return incoming;
        const oldestIncoming = incoming[0]?.ts;
        const olders = prev.filter(
          (m) => oldestIncoming && m.ts < oldestIncoming,
        );
        return [...olders, ...incoming];
      });
      setError(null);
      // Viewing marks the channel read (as the signed-in user) so the
      // sidebar unread dot clears — same behavior as Slack itself.
      const newest = (body.messages || []).at(-1)?.ts;
      if (body.asUser && newest && newest !== lastMarkedRef.current) {
        lastMarkedRef.current = newest;
        void fetch(
          `${BASE_PATH}/api/slack/channels/${encodeURIComponent(channelId)}/read`,
          {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ ts: newest }),
          },
        ).catch(() => {});
      }
    })()
      .catch(async (error) => {
        if (aliveRef.current)
          setError(errorMessage(error, "Failed to load channel"));
      })
      .finally(async () => {
        if (aliveRef.current) setLoading(false);
      });
  }, [channelId]);

  useEffect(() => {
    setMessages([]);
    setLoading(true);
    void loadNewest();
    const t = setInterval(loadNewest, 20_000);
    return () => clearInterval(t);
  }, [loadNewest]);

  useEffect(() => {
    const el = scrollRef.current;
    if (el && stickBottomRef.current) el.scrollTop = el.scrollHeight;
  }, [messages]);

  async function loadOlder() {
    if (!messages.length || loadingOlder) return;
    setLoadingOlder(true);
    await (async () => {
      const res = await fetch(
        `${BASE_PATH}/api/slack/channels/${encodeURIComponent(channelId)}/messages?before=${encodeURIComponent(messages[0].ts)}`,
      );
      const body = await res.json();
      if (!res.ok) throw new Error(body.error || `Failed: ${res.status}`);
      const el = scrollRef.current;
      const prevHeight = el?.scrollHeight || 0;
      stickBottomRef.current = false;
      setMessages((prev) => [...(body.messages || []), ...prev]);
      setHasMore(!!body.hasMore);
      requestAnimationFrame(() => {
        if (el) el.scrollTop = el.scrollHeight - prevHeight;
      });
    })()
      .catch(async (error) => {
        setError(errorMessage(error, "Failed to load older messages"));
      })
      .finally(async () => {
        setLoadingOlder(false);
      });
  }

  async function send(text: string): Promise<boolean> {
    setError(null);
    return postMessage(channelId, text)
      .then(() => {
        stickBottomRef.current = true;
        void loadNewest();
        return true;
      })
      .catch((error) => {
        setError(errorMessage(error, "Failed to send message"));
        return false;
      });
  }

  return (
    <div {...sx(styles.pane, className)}>
      <div
        ref={scrollRef}
        {...stylex.props(styles.scroll)}
        onScroll={(e) => {
          const el = e.currentTarget;
          stickBottomRef.current =
            el.scrollHeight - el.scrollTop - el.clientHeight < 80;
        }}
      >
        <div {...stylex.props(styles.column)}>
          {hasMore && (
            <div {...stylex.props(styles.loadMore)}>
              <Button size="sm" onClick={loadOlder} disabled={loadingOlder}>
                {loadingOlder ? "Loading…" : "Load earlier messages"}
              </Button>
            </div>
          )}
          {loading ? (
            <div {...stylex.props(styles.empty)}>
              Loading channel…
            </div>
          ) : messages.length === 0 ? (
            <div {...stylex.props(styles.empty)}>
              No recent messages.
            </div>
          ) : (
            messages.map((m) => (
              <MessageRow key={m.ts} m={m} channelId={channelId} />
            ))
          )}
        </div>
      </div>
      {error && (
        <InlineAlert
          appearance="plain"
          className={classString(styles.alert)}
        >
          {error}
        </InlineAlert>
      )}
      <div {...stylex.props(styles.composer)}>
        <ChannelComposer
          placeholder="Message the channel as yourself"
          disabled={!asUser}
          disabledHint="Connect Slack in Settings, Account to post as yourself"
          onSend={send}
        />
      </div>
    </div>
  );
}

const styles = stylex.create({
  reactions: {
    marginTop: space.s4,
    display: "flex",
    flexWrap: "wrap",
    gap: space.s4,
  },
  reactionGlyph: { width: space.s16, height: space.s16 },
  message: {
    marginBottom: space.s12,
    display: "flex",
    gap: space.s10,
  },
  reply: { marginTop: space.s8, marginBottom: 0 },
  avatar: {
    marginTop: space.s2,
    width: channelScale.paneAvatar,
    height: channelScale.paneAvatar,
    flexShrink: 0,
    borderRadius: radius.md,
    ["cornerShape"]: corner.squircle,
  },
  initial: {
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: color.active,
    fontSize: text.label,
    lineHeight: leading.small,
    fontWeight: weight.strong,
    color: color.dim,
  },
  main: { minWidth: 0, flex: "1 1 0%" },
  head: { display: "flex", alignItems: "baseline", gap: space.s8 },
  name: {
    userSelect: "text",
    fontSize: text.itemTitle,
    fontWeight: weight.strong,
    color: color.fg,
  },
  time: { fontSize: text.meta, fontWeight: weight.regular, color: color.faint },
  /** "3 replies": a link-weight line, not a row. */
  repliesLink: {
    marginTop: space.s4,
    display: "flex",
    alignItems: "flex-start",
    gap: space.s10,
    textAlign: "left",
    borderRadius: radius.md,
    ["cornerShape"]: corner.squircle,
    padding: 0,
    fontSize: text.meta,
    fontWeight: weight.medium,
    color: color.link,
    textDecoration: {
      default: null,
      ":hover": { default: null, [media.hover]: "underline" },
    },
  },
  thread: {
    marginTop: space.s4,
    borderLeftWidth: stroke.double,
    borderLeftStyle: "solid",
    borderLeftColor: color.line,
    paddingLeft: space.s12,
  },
  threadLoading: {
    paddingBlock: space.s4,
    fontSize: text.label,
    lineHeight: leading.small,
    color: color.faint,
  },
  pane: {
    display: "flex",
    height: "100%",
    minHeight: 0,
    flexDirection: "column",
  },
  scroll: { minHeight: 0, flex: "1 1 0%", overflowY: "auto" },
  column: {
    marginInline: "auto",
    width: "100%",
    maxWidth: geometry.pageNarrow,
    paddingInline: space.s20,
    paddingBlock: space.s16,
  },
  loadMore: {
    marginBottom: space.s12,
    display: "flex",
    justifyContent: "center",
  },
  empty: {
    paddingBlock: space.s32,
    textAlign: "center",
    fontSize: text.label,
    lineHeight: leading.label,
    color: color.faint,
  },
  alert: {
    marginInline: "auto",
    width: "100%",
    maxWidth: geometry.pageNarrow,
    paddingInline: space.s20,
    paddingBlock: space.s8,
  },
  composer: {
    marginInline: "auto",
    width: "100%",
    maxWidth: geometry.sessionColumnPadded,
    flexShrink: 0,
    paddingInline: space.s20,
    paddingTop: space.s4,
    paddingBottom: space.s16,
  },
});
