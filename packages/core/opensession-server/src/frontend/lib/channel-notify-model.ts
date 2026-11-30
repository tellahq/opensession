// What the Channels notifications announce: new direct messages and new
// mentions of you, as Slack's own defaults do, and the per-channel mention
// badge in the sidebar.

import type { Conversation, SearchResult } from "./api/slack-channels";

export interface ChannelAlert {
  /** Names what it is about, so a newer banner replaces an older one. */
  tag: string;
  title: string;
  body: string;
  channelId: string;
  thread?: string;
  /** The message to open at. */
  ts?: string;
}

const direct = (c: Conversation) => c.kind === "dm" || c.kind === "group";
const unreadOf = (c: Conversation | undefined) =>
  c ? (c.unreadCount ?? (c.unread ? 1 : 0)) : 0;

/**
 * Direct and group messages with more unread now than at the last poll.
 * Nothing on the first poll (`previous` null): that is what was already
 * waiting, not news. Hidden ones and the one on screen stay quiet.
 */
export function directMessageAlerts(
  previous: readonly Conversation[] | null,
  next: readonly Conversation[],
  hidden: ReadonlySet<string>,
  activeId?: string,
): ChannelAlert[] {
  if (!previous) return [];
  const before = new Map(previous.map((c) => [c.id, c]));
  const alerts: ChannelAlert[] = [];
  for (const c of next) {
    if (!direct(c) || hidden.has(c.id) || c.id === activeId) continue;
    const added = unreadOf(c) - unreadOf(before.get(c.id));
    if (added <= 0) continue;
    const count = unreadOf(c);
    alerts.push({
      tag: `slack:${c.id}`,
      title: c.name,
      body: count === 1 ? "Sent you a message" : `${count} unread messages`,
      channelId: c.id,
    });
  }
  return alerts;
}

/** Plain text for a banner: Slack markup and mention tokens flattened. */
export function plainText(text: string, max = 140): string {
  const flat = text
    .replace(/\[\[@([^\]]+)\]\]/g, "@$1")
    .replace(/<([^|>]+)\|([^>]+)>/g, "$2")
    .replace(/<([^>]+)>/g, "$1")
    .replace(/[*_~`]/g, "")
    .replace(/\s+/g, " ")
    .trim();
  return flat.length > max ? `${flat.slice(0, max - 1)}…` : flat;
}

/** Mentions newer than `after` (the newest one already announced), oldest
 *  first, skipping hidden conversations. */
export function mentionAlerts(
  items: readonly SearchResult[],
  after: string | null,
  hidden: ReadonlySet<string>,
): ChannelAlert[] {
  if (after === null) return [];
  return items
    .filter(
      (item) =>
        Number(item.message.ts) > Number(after) && !hidden.has(item.channelId),
    )
    .sort((a, b) => Number(a.message.ts) - Number(b.message.ts))
    .map((item) => {
      const where = item.isDirect ? item.channelName : `#${item.channelName}`;
      const alert: ChannelAlert = {
        tag: `slack:${item.channelId}:${item.message.ts}`,
        title: `${item.message.userName} in ${where}`,
        body: plainText(item.message.text),
        channelId: item.channelId,
        ts: item.message.ts,
      };
      if (item.threadTs) alert.thread = item.threadTs;
      return alert;
    });
}

/**
 * The sidebar's mention badge: per unread channel, how many mentions of you
 * came after you last read it here (`readMarks`, a ts per channel). Thread
 * replies count in Threads, not on the channel, as in Slack.
 */
export function mentionCounts(
  items: readonly SearchResult[],
  conversations: readonly Conversation[],
  readMarks: Readonly<Record<string, string>>,
): Map<string, number> {
  const unread = new Set(
    conversations.filter((c) => c.unread && !direct(c)).map((c) => c.id),
  );
  const counts = new Map<string, number>();
  for (const item of items) {
    if (item.threadTs || !unread.has(item.channelId)) continue;
    const mark = readMarks[item.channelId];
    if (mark && Number(item.message.ts) <= Number(mark)) continue;
    counts.set(item.channelId, (counts.get(item.channelId) ?? 0) + 1);
  }
  return counts;
}
