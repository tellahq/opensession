// The Channels place's list of Slack conversations, shared by the sidebar
// and the minibar's unread dot. One poll for the whole app while anything
// reads it, faster while the Channels place is on screen.

import { lightsUp, muteOf, type MuteLevel } from "./channel-mute-model";
import { useEffect, useSyncExternalStore } from "react";
import { isChannelsPage, type Route } from "./app-route";
import { staysHidden } from "./channel-section-model";
import {
  fetchConversations,
  type Conversation,
  type ConversationsPayload,
} from "./api/slack-channels";
import { errorMessage } from "./error-message";
import { keepUnchanged, sameData } from "./keep-unchanged";
import { prefetchConversation } from "./channel-message-cache";

export interface ConversationsSnapshot {
  /** Null until the first answer. */
  payload: ConversationsPayload | null;
  error: string | null;
}

const IDLE_POLL_MS = 90_000;
const FOCUSED_POLL_MS = 20_000;
const LAST_CHANNEL_KEY = "opensession-last-channel";

let snapshot: ConversationsSnapshot = { payload: null, error: null };
const listeners = new Set<() => void>();
let subscribers = 0;
let focused = 0;
let timer: ReturnType<typeof setTimeout> | null = null;
let inFlight: Promise<void> | null = null;

function set(next: Partial<ConversationsSnapshot>) {
  snapshot = { ...snapshot, ...next };
  for (const listener of listeners) listener();
}

function schedule() {
  if (timer) clearTimeout(timer);
  timer = null;
  if (subscribers === 0) return;
  timer = setTimeout(
    () => void refreshConversations(),
    focused > 0 ? FOCUSED_POLL_MS : IDLE_POLL_MS,
  );
}

/** Slack events arriving close together read the list once. */
const ACTIVITY_SETTLE_MS = 400;
let activityTimer: ReturnType<typeof setTimeout> | null = null;
const activityListeners = new Set<(channel: string) => void>();

/**
 * Slack said `channel` changed (the server's `slack_activity` broadcast): the
 * sidebar reads its state again, and an open page showing it refreshes.
 */
export function noteSlackActivity(channel: string): void {
  for (const listener of activityListeners) listener(channel);
  if (subscribers === 0 || activityTimer) return;
  activityTimer = setTimeout(() => {
    activityTimer = null;
    void refreshConversations();
  }, ACTIVITY_SETTLE_MS);
}

/** Hear about Slack activity in any conversation. Returns the unsubscribe. */
export function onSlackActivity(
  listener: (channel: string) => void,
): () => void {
  activityListeners.add(listener);
  return () => activityListeners.delete(listener);
}

/** Ask the server again now. */
export function refreshConversations(): Promise<void> {
  if (inFlight) return inFlight;
  inFlight = fetchConversations()
    .then((payload) => {
      // Unchanged, it stays the same object: every reader (the sidebar, the
      // minibar, the page) would otherwise redraw on each poll. A change
      // keeps the rows it did not touch.
      if (snapshot.error === null && sameData(snapshot.payload, payload))
        return;
      const before = snapshot.payload?.conversations ?? [];
      set({
        payload: {
          ...payload,
          conversations: keepUnchanged(
            before,
            payload.conversations,
            (c) => c.id,
          ),
        },
        error: null,
      });
    })
    .catch((error) =>
      set({ error: errorMessage(error, "Couldn't load your Slack channels") }),
    )
    .finally(() => {
      inFlight = null;
      schedule();
    });
  return inFlight;
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  subscribers += 1;
  if (subscribers === 1 && !inFlight) void refreshConversations();
  return () => {
    listeners.delete(listener);
    subscribers -= 1;
    if (subscribers === 0 && timer) {
      clearTimeout(timer);
      timer = null;
    }
  };
}

const read = () => snapshot;

/**
 * The person's Slack conversations. `focus` polls faster while the caller is
 * on screen: the Channels list passes it, the minibar's dot does not.
 */
export function useSlackConversations(focus = false): ConversationsSnapshot {
  useEffect(() => {
    if (!focus) return;
    focused += 1;
    void refreshConversations();
    return () => {
      focused -= 1;
    };
  }, [focus]);
  return useSyncExternalStore(subscribe, read, read);
}

/** The conversations as last loaded, without subscribing to the poll. */
export function peekConversations(): readonly Conversation[] | null {
  return snapshot.payload?.connected ? snapshot.payload.conversations : null;
}

/** Clear a conversation's dot right away, ahead of the next poll. */
export function markConversationSeen(id: string): void {
  const payload = snapshot.payload;
  if (!payload) return;
  const row = payload.conversations.find((c) => c.id === id);
  if (!row || (!row.unread && !row.unreadCount)) return;
  set({
    payload: {
      ...payload,
      conversations: payload.conversations.map((c) =>
        c.id === id ? { ...c, unread: false, unreadCount: undefined } : c,
      ),
    },
  });
}

/** Marked unread from a message: show its dot again. */
export function markConversationUnread(id: string): void {
  const payload = snapshot.payload;
  if (!payload) return;
  set({
    payload: {
      ...payload,
      conversations: payload.conversations.map((c) =>
        c.id === id ? { ...c, unread: true } : c,
      ),
    },
  });
}

/** Anything unread you have not hidden: the minibar's dot. */
export function hasUnreadConversation(
  conversations: readonly Conversation[] | undefined,
  hidden: ReadonlySet<string>,
  mutes: ReadonlyMap<string, MuteLevel> = new Map(),
): boolean {
  // A conversation set to mentions only or muted does not light the dot.
  return !!conversations?.some(
    (c) => c.unread && !staysHidden(c, hidden) && lightsUp(muteOf(mutes, c.id)),
  );
}

export function rememberChannel(id: string): void {
  try {
    localStorage.setItem(LAST_CHANNEL_KEY, id);
  } catch {}
}

export function lastChannel(): string | undefined {
  try {
    return localStorage.getItem(LAST_CHANNEL_KEY) || undefined;
  } catch {
    return undefined;
  }
}

/** Warm the conversation Channels would reopen (a hover on its minibar
 *  button), so the click shows it at once. */
export function prefetchLastChannel(): void {
  const id = lastChannel();
  if (id && !isChannelsPage(id)) prefetchConversation(id);
}

/** The Channels route for `target` (a conversation id, or Threads or
 *  Drafts & sent), or for whichever of those was last open there. */
export function channelsRoute(target?: string): Route {
  const shown = target ?? lastChannel();
  if (!shown) return { view: "channels" };
  return isChannelsPage(shown)
    ? { view: "channels", page: shown }
    : { view: "channels", id: shown };
}

export interface ConversationLabel {
  label: string;
  conversation: Pick<Conversation, "kind" | "name" | "avatarUrl">;
}

/** How a conversation is named in a list: `#name` for a channel, the
 *  person's (or people's) name for a direct message. Falls back to what the
 *  caller knows when the conversation is not in the person's list. */
export function conversationLabel(
  conversations: readonly Conversation[] | undefined,
  id: string,
  fallback?: { name: string; isDirect: boolean },
): ConversationLabel {
  const listed = conversations?.find((c) => c.id === id);
  const conversation = listed ?? {
    kind: fallback?.isDirect ? ("dm" as const) : ("channel" as const),
    name: fallback?.name ?? id,
  };
  const direct = conversation.kind === "dm" || conversation.kind === "group";
  return {
    label: direct ? conversation.name : `#${conversation.name}`,
    conversation,
  };
}
