// Unreads: which conversations to show and which of their messages are new.
import type { ChannelMessage, Conversation } from "./api/slack-channels";
import { staysHidden } from "./channel-section-model";

/** Most conversations the page loads at once, as Slack's Unreads pages. */
export const UNREADS_LIMIT = 20;
/** Most new messages a conversation shows before "Open to read more". */
export const UNREAD_MESSAGES_LIMIT = 15;

/** Unread conversations you have not hidden, most recent first. */
export function unreadConversations(
  conversations: readonly Conversation[],
  hidden: ReadonlySet<string>,
): Conversation[] {
  return conversations
    .filter((c) => c.unread && !staysHidden(c, hidden))
    .sort((a, b) => Number(b.latestTs ?? 0) - Number(a.latestTs ?? 0))
    .slice(0, UNREADS_LIMIT);
}

export interface UnreadSlice {
  messages: ChannelMessage[];
  /** New messages left out above the ones shown. */
  more: number;
}

/**
 * The messages after `lastRead`, oldest first, at most the newest
 * UNREAD_MESSAGES_LIMIT. Without a read mark, or when the mark is past
 * every message (Slack's count ran ahead), the last `count` messages, at
 * least one.
 */
export function unreadMessages(
  messages: readonly ChannelMessage[],
  lastRead: string | undefined,
  count = 1,
): UnreadSlice {
  const sorted = [...messages].sort((a, b) => Number(a.ts) - Number(b.ts));
  let fresh = lastRead
    ? sorted.filter((m) => Number(m.ts) > Number(lastRead))
    : [];
  if (!fresh.length) fresh = sorted.slice(-Math.max(1, count));
  const shown = fresh.slice(-UNREAD_MESSAGES_LIMIT);
  return { messages: shown, more: fresh.length - shown.length };
}

/** The conversation the keys move to: `by` steps from `current`, kept in
 *  the list. */
export function stepUnread(
  ids: readonly string[],
  current: string | undefined,
  by: 1 | -1,
): string | undefined {
  if (!ids.length) return undefined;
  const at = current ? ids.indexOf(current) : -1;
  if (at < 0) return ids[0];
  return ids[Math.min(ids.length - 1, Math.max(0, at + by))];
}
