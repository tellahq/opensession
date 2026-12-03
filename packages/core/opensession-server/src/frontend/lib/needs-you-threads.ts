// The threads Needs you shows, kept for the page's life and loaded ahead of
// it: the sidebar's count refreshes the list every half minute, and each new
// or moved session's latest exchange loads then, so opening the page paints
// every thread at once instead of a spinner per card.

import { useSyncExternalStore } from "react";
import { fetchSession, fetchSessionThread, type SessionThread } from "./api";
import { errorMessage } from "./error-message";
import type { UnifiedSession } from "./types";

export type LoadedThread = SessionThread | { error: string };

/** What a Needs you card needs to load: its session and when it last moved. */
interface ThreadItem {
  sessionId: string;
  lastActivity: string;
}

/** Threads loaded at the same time. */
const CONCURRENCY = 4;

/** Per session: the thread as last loaded, and the activity it was read at. */
const threads = new Map<string, { at: string; thread: LoadedThread }>();
/** Sessions the app's list does not carry (older or someone else's), for the
 *  reply box. Null when the server does not know the id. */
const sessions = new Map<string, UnifiedSession | null>();
const loading = new Set<string>();
const queue: ThreadItem[] = [];
let running = 0;
const listeners = new Set<() => void>();

/** What the page reads: a new object whenever anything lands, so a render
 *  memoized on it sees the change. */
export interface NeedsYouThreads {
  /** The thread as last loaded, possibly from before its latest activity
   *  while the new copy loads; undefined before the first load. */
  thread(sessionId: string): LoadedThread | undefined;
  /** The session for the reply box when the app's list lacks it. */
  session(sessionId: string): UnifiedSession | undefined;
}

function snapshotOf(): NeedsYouThreads {
  const shownThreads = new Map(
    [...threads].map(([id, loaded]) => [id, loaded.thread]),
  );
  const shownSessions = new Map(sessions);
  return {
    thread: (id) => shownThreads.get(id),
    session: (id) => shownSessions.get(id) ?? undefined,
  };
}

let snapshot = snapshotOf();

function changed() {
  snapshot = snapshotOf();
  for (const listener of listeners) listener();
}

function pump() {
  while (running < CONCURRENCY && queue.length) {
    const item = queue.shift()!;
    running++;
    void load(item).finally(() => {
      running--;
      loading.delete(item.sessionId);
      pump();
    });
  }
}

async function load({ sessionId, lastActivity }: ThreadItem) {
  const [thread, session] = await Promise.all([
    fetchSessionThread(sessionId).then(
      (t): LoadedThread => t,
      (e): LoadedThread => ({
        error: errorMessage(e, "Couldn't load the conversation"),
      }),
    ),
    sessions.has(sessionId)
      ? Promise.resolve(undefined)
      : fetchSession(sessionId).catch(() => undefined),
  ]);
  // A failed reload keeps the copy already shown.
  const had = threads.get(sessionId);
  if (!("error" in thread) || !had || "error" in had.thread)
    threads.set(sessionId, { at: lastActivity, thread });
  if (session !== undefined) sessions.set(sessionId, session);
  changed();
}

/**
 * Load every thread not loaded at its current activity, newest list order
 * first, and forget the ones that left the list. Safe to call on every
 * refresh: what is loaded or loading is skipped.
 */
export function loadNeedsYouThreads(items: readonly ThreadItem[]) {
  const ids = new Set(items.map((item) => item.sessionId));
  let pruned = false;
  for (const id of threads.keys())
    if (!ids.has(id)) {
      threads.delete(id);
      sessions.delete(id);
      pruned = true;
    }
  for (const item of items) {
    if (threads.get(item.sessionId)?.at === item.lastActivity) continue;
    if (loading.has(item.sessionId)) continue;
    loading.add(item.sessionId);
    queue.push(item);
  }
  if (pruned) changed();
  pump();
}

/** The whole conversation in place of its first ask and latest turn. */
export async function loadWholeThread(item: ThreadItem): Promise<void> {
  const thread = await fetchSessionThread(item.sessionId, { all: true });
  threads.set(item.sessionId, { at: item.lastActivity, thread });
  changed();
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** Every thread and session loaded so far, re-rendering as more land. */
export function useNeedsYouThreads(): NeedsYouThreads {
  return useSyncExternalStore(
    subscribe,
    () => snapshot,
    () => snapshot,
  );
}
