/**
 * The Plain queue the Support page reads, shared by its two halves.
 *
 * In the new layout the ticket list is the sidebar and the open ticket is the
 * page beside it, so the two no longer share a component to hold the queue
 * in. They share this instead: one fetch, one poll, and one edit count, so an
 * edit made from a row's menu reaches the open ticket now rather than at its
 * next poll, and a change made in the ticket reaches the list.
 *
 * It polls only while something is subscribed, on the same gentle cadence
 * the sidebar polls Plain on (the server caches ~60s, and drops that cache on
 * every edit made from here). Nothing runs at import time.
 */

import { useSyncExternalStore } from "react";
import { fetchSupportThreads } from "./api";
import type { SupportThread } from "./types";

export interface SupportQueueState {
  /** The queue as of the last good answer, or null before the first one. */
  threads: SupportThread[] | null;
  /** Why the last fetch failed, cleared by the next good one. */
  error: string | null;
  /** Bumped by every edit made from the list, so the open ticket refetches. */
  edits: number;
}

const POLL_MS = 60_000;

let state: SupportQueueState = { threads: null, error: null, edits: 0 };
const listeners = new Set<() => void>();
let timer: ReturnType<typeof setInterval> | null = null;

function set(next: Partial<SupportQueueState>) {
  state = { ...state, ...next };
  for (const listener of listeners) listener();
}

/** Fetch the queue again. A failure while tickets are on screen keeps them:
 *  the list is the queue as of the last good answer, not an error page. */
export function reloadSupportQueue(): Promise<void> {
  return fetchSupportThreads()
    .then((threads) => set({ threads, error: null }))
    .catch((e) => set({ error: e?.message || "Failed to load the queue" }));
}

/** Change the queue on screen before Plain answers (an optimistic edit). */
export function updateSupportQueue(
  change: (threads: SupportThread[]) => SupportThread[],
) {
  if (state.threads) set({ threads: change(state.threads) });
}

/** Tell the open ticket that the list changed it. */
export function noteSupportTicketEdited() {
  set({ edits: state.edits + 1 });
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  if (listeners.size === 1) {
    void reloadSupportQueue();
    timer = setInterval(() => {
      if (document.visibilityState === "hidden") return;
      void reloadSupportQueue();
    }, POLL_MS);
  }
  return () => {
    listeners.delete(listener);
    if (listeners.size === 0 && timer) {
      clearInterval(timer);
      timer = null;
    }
  };
}

const getState = () => state;

export function useSupportQueue(): SupportQueueState {
  return useSyncExternalStore(subscribe, getState, getState);
}
