import {
  fetchConversationInfo,
  fetchMessages,
  type ChannelMessage,
  type ConversationInfo,
} from "./api/slack-channels";

/**
 * The last page seen of each recent conversation and thread, so switching
 * back to one shows it at once while the fresh page loads, as Slack does.
 * In memory only: a reload starts cold.
 */
export interface CachedConversation {
  messages: ChannelMessage[];
  hasMore: boolean;
  asUser: boolean;
  /** When it was fetched (ms). */
  at: number;
}

/** How many conversations and threads are kept, least recent dropped. */
const MAX_KEPT = 40;
/** A hover does not fetch again a conversation seen this recently. */
const PREFETCH_FRESH_MS = 30_000;

const kept = new Map<string, CachedConversation>();
const prefetching = new Set<string>();

export function conversationKey(id: string, thread?: string): string {
  return thread ? `${id}/${thread}` : id;
}

export function cachedConversation(
  key: string,
): CachedConversation | undefined {
  return kept.get(key);
}

export function rememberConversation(
  key: string,
  entry: CachedConversation,
): void {
  // Map order is insertion order: re-inserting marks it most recent.
  kept.delete(key);
  kept.set(key, entry);
  for (const oldest of kept.keys()) {
    if (kept.size <= MAX_KEPT) break;
    kept.delete(oldest);
  }
}

/**
 * Each recent conversation's header details (name, topic, member count), so
 * the header opens whole instead of filling in once they load.
 */
const infoKept = new Map<string, { info: ConversationInfo; at: number }>();
const loadingInfo = new Set<string>();

export function cachedInfo(id: string): ConversationInfo | null {
  return infoKept.get(id)?.info ?? null;
}

export function rememberInfo(id: string, info: ConversationInfo): void {
  infoKept.delete(id);
  infoKept.set(id, { info, at: Date.now() });
  for (const oldest of infoKept.keys()) {
    if (infoKept.size <= MAX_KEPT) break;
    infoKept.delete(oldest);
  }
}

/** The conversation's details, read again and kept for its next opening. */
export function loadInfo(id: string): Promise<ConversationInfo> {
  return fetchConversationInfo(id).then((info) => {
    rememberInfo(id, info);
    return info;
  });
}

/** Load a conversation ahead of its click (a hover on its sidebar row, or
 *  on Channels in the minibar for the one last open there). Reads only: it
 *  does not move the Slack read cursor. */
export function prefetchConversation(id: string): void {
  const info = infoKept.get(id);
  if (
    (!info || Date.now() - info.at >= PREFETCH_FRESH_MS) &&
    !loadingInfo.has(id)
  ) {
    loadingInfo.add(id);
    void loadInfo(id)
      .catch(() => {})
      .finally(() => loadingInfo.delete(id));
  }
  const current = kept.get(id);
  if (current && Date.now() - current.at < PREFETCH_FRESH_MS) return;
  if (prefetching.has(id)) return;
  prefetching.add(id);
  void fetchMessages(id)
    .then((page) => {
      // An open conversation may have written a newer page meanwhile.
      const now = kept.get(id);
      if (now && now.at > (current?.at ?? 0)) return;
      rememberConversation(id, {
        messages: page.messages,
        hasMore: page.hasMore,
        asUser: page.asUser,
        at: Date.now(),
      });
    })
    .catch(() => {})
    .finally(() => prefetching.delete(id));
}

/** A message on its way: shown at once, dimmed, until Slack has it. */
export function pendingMessage(
  text: string,
  shown: ChannelMessage[],
  files: File[],
): ChannelMessage {
  const me = shown.findLast((message) => message.mine);
  return {
    // After every real ts, so it sorts last; never sent to Slack.
    ts: (Date.now() / 1000).toFixed(6),
    userId: me?.userId,
    userName: me?.userName ?? "You",
    avatarUrl: me?.avatarUrl,
    text,
    isBot: false,
    mine: true,
    pending: true,
    files: files.map((file) => ({ name: file.name })),
  };
}
