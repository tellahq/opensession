import { useEffect, useEffectEvent, useRef, useState } from "react";
import {
  deleteMessage,
  editMessage,
  fetchMessages,
  markRead,
  postMessage,
  scheduleMessage,
  setReaction,
  uploadFile,
  type ChannelMessage,
} from "../lib/api/slack-channels";
import {
  firstUnread,
  toggledReactions,
  tsBefore,
  type ReactionLook,
} from "../lib/channel-messages";
import { errorMessage } from "../lib/error-message";
import { keepUnchanged } from "../lib/keep-unchanged";
import { setReadMark } from "../lib/channel-read-marks";
import { scheduledWhen } from "../../shared/slack-scheduled";
import {
  markConversationSeen,
  markConversationUnread,
  onSlackActivity,
} from "../lib/slack-conversations";
import { toast } from "../ui/toast";
import {
  cachedConversation,
  conversationKey,
  pendingMessage,
  rememberConversation,
} from "../lib/channel-message-cache";

/** The open conversation refreshes this often while the page is in view:
 *  close to live, inside Slack's per-method rate tier. */
const POLL_MS = 4_000;
/** And this often while the tab is in the background. */
const HIDDEN_POLL_MS = 30_000;

export interface ChannelMessagesState {
  messages: ChannelMessage[];
  loading: boolean;
  error: string | null;
  hasMore: boolean;
  loadingOlder: boolean;
  /** Read with the person's own grant, so they can post and react. */
  asUser: boolean;
  loadOlder: () => Promise<void>;
  send: (text: string, broadcast?: boolean, files?: File[]) => Promise<boolean>;
  /** Have Slack send it later (Unix seconds). */
  schedule: (text: string, postAt: number) => Promise<boolean>;
  react: (message: ChannelMessage, name: string, look?: ReactionLook) => void;
  /** The ts of the message open for editing. */
  editing: string | null;
  setEditing: (ts: string | null) => void;
  /** Save an edit of the person's own message. */
  edit: (message: ChannelMessage, text: string) => Promise<boolean>;
  /** Delete the person's own message. */
  remove: (message: ChannelMessage) => void;
  reload: () => void;
  /** Where Slack's "New" line goes: the first message from someone else
   *  that was unread when the conversation opened. */
  unreadFrom?: string;
  /** Leave `message` and everything after it unread, until you come back. */
  markUnread: (message: ChannelMessage) => void;
  /** Esc: read up to the newest message and drop the "New" line. */
  markAllRead: () => void;
}

/**
 * One Slack conversation, or one thread in it (`thread` is the parent's
 * ts): the newest page, polled while open, with older pages on request.
 * Opening a channel marks it read as the person, as Slack does.
 */
export function useChannelMessages(
  channelId: string,
  thread?: string,
): ChannelMessagesState {
  const key = conversationKey(channelId, thread);
  const [messages, setMessages] = useState<ChannelMessage[]>(
    () => cachedConversation(key)?.messages ?? [],
  );
  // The conversation whose fresh page `messages` holds, so the cache is
  // written under the right key and never with the previous one's page.
  const [loadedKey, setLoadedKey] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [hasMore, setHasMore] = useState(false);
  const [loadingOlder, setLoadingOlder] = useState(false);
  const [asUser, setAsUser] = useState(true);
  const [reloadKey, setReloadKey] = useState(0);
  const [editing, setEditing] = useState<string | null>(null);
  const lastMarked = useRef("");
  // The read cursor as the conversation opened, for the "New" line.
  const [lastRead, setLastRead] = useState<string | null>(null);
  // Marked unread: stop reading new messages until the person comes back.
  const heldUnread = useRef(false);
  // The open conversation's fetch, so a send can refresh it in place.
  const refresh = useRef<(() => Promise<void>) | null>(null);

  const markNewest = useEffectEvent((page: ChannelMessage[], user: boolean) => {
    if (thread || !user || heldUnread.current) return;
    const newest = page.at(-1)?.ts;
    if (!newest || newest === lastMarked.current) return;
    lastMarked.current = newest;
    markConversationSeen(channelId);
    setReadMark(channelId, newest);
    void markRead(channelId, newest).catch(() => {});
  });

  // Keep the latest page for the next time this conversation opens.
  useEffect(() => {
    if (loadedKey !== key) return;
    rememberConversation(key, {
      messages: messages.filter((message) => !message.pending),
      hasMore,
      asUser,
      at: Date.now(),
    });
  }, [key, loadedKey, messages, hasMore, asUser]);

  useEffect(() => {
    let alive = true;
    let timer: ReturnType<typeof setTimeout> | null = null;
    let inFlight = false;
    // Seen before: show the last page at once, and refresh it in place.
    const cached = cachedConversation(conversationKey(channelId, thread));
    let shown = !!cached;
    setMessages(cached?.messages ?? []);
    setLoadedKey(null);
    setLoading(!cached);
    setError(null);
    setHasMore(cached?.hasMore ?? false);
    if (cached) setAsUser(cached.asUser);
    setEditing(null);
    setLastRead(null);
    lastMarked.current = "";
    heldUnread.current = false;
    let opening = !thread;
    const next = () => {
      if (timer) clearTimeout(timer);
      timer = setTimeout(
        load,
        document.visibilityState === "visible" ? POLL_MS : HIDDEN_POLL_MS,
      );
    };
    const load = async () => {
      if (inFlight) return;
      inFlight = true;
      await fetchMessages(channelId, { thread, read: opening })
        .then((page) => {
          if (!alive) return;
          if (opening) setLastRead(page.lastRead ?? null);
          opening = false;
          shown = true;
          setAsUser(page.asUser);
          setHasMore((previous) => previous || page.hasMore);
          setMessages((previous) => {
            // Messages still on their way stay at the end until Slack has
            // them.
            const pending = previous.filter(
              (m) => m.pending && !page.messages.some((p) => p.ts === m.ts),
            );
            if (!previous.length) return page.messages;
            // Keep older pages loaded above the newest one.
            const oldest = page.messages[0]?.ts;
            const older = oldest
              ? previous.filter(
                  (m) => !m.pending && Number(m.ts) < Number(oldest),
                )
              : [];
            // A poll that changed nothing leaves the list as it was, so the
            // rows on screen are not rebuilt every few seconds.
            return keepUnchanged(
              previous,
              [...older, ...page.messages, ...pending],
              (m) => m.ts,
            );
          });
          setLoadedKey(conversationKey(channelId, thread));
          setError(null);
          markNewest(page.messages, page.asUser);
        })
        .catch((e) => {
          // A missed refresh of a conversation on screen is not worth a
          // banner; the next one usually lands.
          if (alive && !shown)
            setError(errorMessage(e, "Couldn't load messages"));
        });
      inFlight = false;
      if (!alive) return;
      setLoading(false);
      next();
    };
    // Back to the tab: refresh now rather than at the slow cadence's end.
    const onVisible = () => {
      if (document.visibilityState === "visible") void load();
    };
    document.addEventListener("visibilitychange", onVisible);
    // Slack said this conversation changed: read it now.
    const stopActivity = onSlackActivity((changed) => {
      if (changed === channelId) void load();
    });
    refresh.current = load;
    void load();
    return () => {
      alive = false;
      refresh.current = null;
      document.removeEventListener("visibilitychange", onVisible);
      stopActivity();
      if (timer) clearTimeout(timer);
    };
  }, [channelId, thread, reloadKey]);

  function markUnread(message: ChannelMessage) {
    if (thread || !asUser) return;
    const cursor = tsBefore(message.ts);
    heldUnread.current = true;
    lastMarked.current = "";
    setLastRead(cursor);
    markConversationUnread(channelId);
    void markRead(channelId, cursor).catch(() => {
      toast("Couldn't mark it unread", { variant: "error" });
    });
  }

  function markAllRead() {
    heldUnread.current = false;
    setLastRead(null);
    const newest = messages.at(-1)?.ts;
    if (thread || !asUser || !newest) return;
    lastMarked.current = newest;
    markConversationSeen(channelId);
    setReadMark(channelId, newest);
    void markRead(channelId, newest).catch(() => {});
  }

  async function loadOlder() {
    const oldest = messages[0]?.ts;
    if (!oldest || loadingOlder || thread) return;
    setLoadingOlder(true);
    await fetchMessages(channelId, { before: oldest })
      .then((page) => {
        setMessages((previous) => [...page.messages, ...previous]);
        setHasMore(page.hasMore);
      })
      .catch((e) => {
        toast(errorMessage(e, "Couldn't load older messages"), {
          variant: "error",
        });
      })
      .finally(() => setLoadingOlder(false));
  }

  async function send(
    text: string,
    broadcast = false,
    files: File[] = [],
  ): Promise<boolean> {
    // Shown at once, as Slack does, and swapped for Slack's copy after.
    const pending = pendingMessage(text, messages, files);
    setMessages((previous) => [...previous, pending]);
    let settled = pending.ts;
    const drop = () =>
      setMessages((previous) =>
        previous.filter((m) => !(m.pending && m.ts === settled)),
      );
    try {
      const uploaded = [];
      for (const file of files)
        uploaded.push(await uploadFile(channelId, file));
      const sent = await postMessage(
        channelId,
        text,
        thread ? { ts: thread, broadcast } : undefined,
        uploaded,
      );
      // Settle it under Slack's ts until the refresh brings Slack's copy.
      const ts = sent.ts;
      if (ts) {
        const local = settled;
        setMessages((previous) =>
          previous.map((m) => (m.pending && m.ts === local ? { ...m, ts } : m)),
        );
        settled = ts;
      }
      await refresh.current?.();
      drop();
      return true;
    } catch (e) {
      drop();
      toast(errorMessage(e, "Couldn't send the message"), { variant: "error" });
      return false;
    }
  }

  async function schedule(text: string, postAt: number): Promise<boolean> {
    return scheduleMessage(channelId, text, postAt, thread)
      .then(() => {
        toast(`Scheduled for ${scheduledWhen(postAt).toLowerCase()}`);
        return true;
      })
      .catch((e) => {
        toast(errorMessage(e, "Couldn't schedule the message"), {
          variant: "error",
        });
        return false;
      });
  }

  function replace(ts: string, next: (m: ChannelMessage) => ChannelMessage) {
    setMessages((previous) => previous.map((m) => (m.ts === ts ? next(m) : m)));
  }

  function react(message: ChannelMessage, name: string, look?: ReactionLook) {
    const before = message.reactions ?? [];
    const remove = !!before.find((r) => r.name === name)?.mine;
    replace(message.ts, (m) => ({
      ...m,
      reactions: toggledReactions(m, name, look),
    }));
    void setReaction(channelId, message.ts, name, remove).catch((e) => {
      replace(message.ts, (m) => ({ ...m, reactions: before }));
      toast(errorMessage(e, "Couldn't react"), { variant: "error" });
    });
  }

  async function edit(message: ChannelMessage, text: string) {
    if (text === message.source) {
      setEditing(null);
      return true;
    }
    try {
      const saved = await editMessage(channelId, message.ts, text);
      replace(message.ts, (m) => ({
        ...m,
        text: saved.text,
        source: saved.source,
        edited: true,
      }));
      setEditing(null);
      return true;
    } catch (e) {
      toast(errorMessage(e, "Couldn't save the edit"), { variant: "error" });
      return false;
    }
  }

  function remove(message: ChannelMessage) {
    const index = messages.findIndex((m) => m.ts === message.ts);
    setMessages((previous) => previous.filter((m) => m.ts !== message.ts));
    void deleteMessage(channelId, message.ts).catch((e) => {
      setMessages((previous) =>
        previous.some((m) => m.ts === message.ts)
          ? previous
          : previous.toSpliced(Math.max(index, 0), 0, message),
      );
      toast(errorMessage(e, "Couldn't delete the message"), {
        variant: "error",
      });
    });
  }

  return {
    messages,
    loading,
    error,
    hasMore,
    loadingOlder,
    asUser,
    loadOlder,
    send,
    schedule,
    react,
    editing,
    setEditing,
    edit,
    remove,
    reload: () => setReloadKey((key) => key + 1),
    unreadFrom: firstUnread(messages, lastRead),
    markUnread,
    markAllRead,
  };
}
