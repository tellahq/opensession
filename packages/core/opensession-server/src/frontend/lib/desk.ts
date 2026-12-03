// The Desk: a standing coordinator session per person (src/server/desk.ts),
// which the native app's voice calls and old links still open. The web's
// first row is Needs you instead: everything waiting on you, read from the
// Desk's live state endpoint, which needs no model to build.

import { useSyncExternalStore } from "react";
import { z } from "zod";
import { getCurrentUser } from "../components/UserPicker";
import { request } from "./api/request";
import { DeskTextNavigationClient } from "./desk-text-navigation-client";
import { loadNeedsYouThreads } from "./needs-you-threads";

// One navigation client per Desk for the page's life. It connects on the first
// send and lets the Desk's show_in_app open another session in this browser.
const navigationClients = new Map<string, DeskTextNavigationClient>();

/** The browser-navigation link for a Desk session's prompts. */
export function deskNavigationFor(sessionId: string): DeskTextNavigationClient {
  let client = navigationClients.get(sessionId);
  if (!client) {
    client = new DeskTextNavigationClient(sessionId);
    navigationClients.set(sessionId, client);
  }
  return client;
}

/**
 * Openings for an empty Desk, named after what it does: read the state of your
 * sessions, start new ones, steer running ones. Picking one fills the composer
 * rather than sending, so the unfinished ones ("…") are yours to complete and
 * nothing with side effects fires on a single tap.
 */
export const DESK_SUGGESTIONS = [
  "What needs me?",
  "What's running?",
  "What shipped today?",
  "Start a session to…",
  "Check on…",
  "Remind me to…",
] as const;

/** The composer text a suggestion leaves: an unfinished one drops its
 *  ellipsis and leaves the cursor after a space. */
export function deskSuggestionText(suggestion: string): string {
  return suggestion.endsWith("…") ? `${suggestion.slice(0, -1)} ` : suggestion;
}

/**
 * The Desk shows one exchange at a time: your last message and what came
 * after it. Earlier turns are already compacted out of the model's context
 * (server desk.ts, DESK_COMPACTION), so the view drops them too, behind a
 * "Show earlier" toggle. An indexed transcript is trimmed at the same point,
 * and live entries the index does not know yet always stay.
 */
/** What the Desk renders of its transcript, and whether anything was cut. */
export interface DeskExchange<E, I> {
  entries: E[];
  index: I[] | undefined;
  trimmed: boolean;
}

export function deskLatestExchange<
  E extends { id: string; type: string; turnBoundary?: boolean },
  I extends { id: string; role: string },
>(entries: readonly E[], index: readonly I[] | undefined): DeskExchange<E, I> {
  if (index && index.length > 0) {
    const cut = index.findLastIndex((entry) => entry.role === "user");
    if (cut <= 0)
      return { entries: [...entries], index: [...index], trimmed: false };
    const kept = index.slice(cut);
    const keptIds = new Set(kept.map((entry) => entry.id));
    const indexed = new Set(index.map((entry) => entry.id));
    return {
      entries: entries.filter(
        (entry) => keptIds.has(entry.id) || !indexed.has(entry.id),
      ),
      index: kept,
      trimmed: true,
    };
  }
  const cut = entries.findLastIndex(
    (entry) => entry.type === "user" && !entry.turnBoundary,
  );
  if (cut <= 0)
    return { entries: [...entries], index: undefined, trimmed: false };
  return { entries: entries.slice(cut), index: undefined, trimmed: true };
}

const deskItemSchema = z.object({
  sessionId: z.string(),
  title: z.string(),
  repo: z.string().optional(),
  lastActivity: z.string(),
  question: z
    .object({
      /** `session`: the run's own question card, answered over the socket.
       *  `human`: an ask addressed to you, answered in its session. */
      kind: z.enum(["session", "human"]).optional(),
      questionId: z.string().optional(),
      text: z.string(),
      options: z.array(z.string()).optional(),
    })
    .optional(),
  pr: z
    .object({
      number: z.number(),
      url: z.string().optional(),
      state: z.string().optional(),
      checks: z
        .object({ passed: z.number(), failed: z.number(), pending: z.number() })
        .optional(),
    })
    .optional(),
});

const deskStateSchema = z.object({
  waiting: z.array(deskItemSchema),
  review: z.array(deskItemSchema),
  running: z.array(deskItemSchema),
  more: z.object({
    waiting: z.number(),
    review: z.number(),
    running: z.number(),
  }),
});

export type DeskBoardItem = z.infer<typeof deskItemSchema>;
export type DeskBoardState = z.infer<typeof deskStateSchema>;

/** Your sessions as the Desk sees them: waiting on you, finished and unread,
 *  and running (server desk-state.ts). */
export async function fetchDeskState(
  signal?: AbortSignal,
  /** Rows per bucket; the server's glance when left out. */
  limit?: number,
): Promise<DeskBoardState> {
  const user = encodeURIComponent(getCurrentUser());
  const rows = limit ? `&limit=${limit}` : "";
  const body = await request<unknown>(`/desk/state?user=${user}${rows}`, {
    signal,
    label: "Couldn't load your sessions",
  });
  const state = deskStateSchema.parse(body);
  lastState = { user: getCurrentUser(), state };
  return state;
}

/** Everything waiting on you, for the Needs you page: questions first, then
 *  finished work you have not opened since (server desk-state.ts). */
export async function fetchNeedsYou(
  signal?: AbortSignal,
): Promise<DeskBoardItem[]> {
  const user = encodeURIComponent(getCurrentUser());
  const body = await request<unknown>(`/desk/state?user=${user}&limit=50`, {
    signal,
    label: "Couldn't load what needs you",
  });
  const state = deskStateSchema.parse(body);
  setNeedsYou(needsYouItems(state));
  // Each card's conversation loads now, before the page opens.
  loadNeedsYouThreads(lastNeedsYou!.items);
  return lastNeedsYou!.items;
}

/** One list: the questions, then the unread work, each newest first. */
export function needsYouItems(state: DeskBoardState): DeskBoardItem[] {
  return [...state.waiting, ...state.review];
}

let lastNeedsYou: { user: string; items: DeskBoardItem[] } | null = null;
const needsYouListeners = new Set<() => void>();

function setNeedsYou(items: DeskBoardItem[]) {
  lastNeedsYou = { user: getCurrentUser(), items };
  for (const listener of needsYouListeners) listener();
}

/** The list as last loaded on this page, so a reopened page paints at once. */
export function lastNeedsYouItems(): DeskBoardItem[] | null {
  return lastNeedsYou?.user === getCurrentUser() ? lastNeedsYou.items : null;
}

/** Take one item off the list at once (read, answered, replied to), before
 *  the next load confirms it. */
export function dropNeedsYou(sessionId: string) {
  const items = lastNeedsYouItems();
  if (items) setNeedsYou(items.filter((item) => item.sessionId !== sessionId));
}

/** How often the sidebar's count refreshes while nothing else loads it. */
const NEEDS_YOU_POLL_MS = 30_000;
let needsYouTimer: number | undefined;

function loadNeedsYouQuietly() {
  if (!document.hidden) void fetchNeedsYou().catch(() => {});
}

function subscribeNeedsYou(listener: () => void) {
  needsYouListeners.add(listener);
  if (needsYouListeners.size === 1) {
    loadNeedsYouQuietly();
    needsYouTimer = window.setInterval(loadNeedsYouQuietly, NEEDS_YOU_POLL_MS);
    document.addEventListener("visibilitychange", loadNeedsYouQuietly);
  }
  return () => {
    needsYouListeners.delete(listener);
    if (needsYouListeners.size > 0) return;
    window.clearInterval(needsYouTimer);
    document.removeEventListener("visibilitychange", loadNeedsYouQuietly);
  };
}

/** Everything waiting on you, kept fresh while anything shows it: null
 *  until the first load lands. */
export function useNeedsYou(): DeskBoardItem[] | null {
  return useSyncExternalStore(subscribeNeedsYou, lastNeedsYouItems, () => null);
}

/** Reload the list now (the page opening, a reply landing). */
export function refreshNeedsYou(signal?: AbortSignal) {
  return fetchNeedsYou(signal);
}

let lastState: { user: string; state: DeskBoardState } | null = null;

/** The board as last loaded on this page, so a reopened Desk paints it at
 *  once while the fresh copy loads. */
export function lastDeskState(): DeskBoardState | null {
  return lastState?.user === getCurrentUser() ? lastState.state : null;
}

/** Answer an ask a session put to you (ask_human) here rather than in
 *  Slack; the server checks you are the person it was asked of. */
export async function answerHumanAsk(
  askId: string,
  answer: string,
): Promise<void> {
  await request<unknown>(`/human-asks/${encodeURIComponent(askId)}/answer`, {
    method: "POST",
    body: { answer, user: getCurrentUser() },
    label: "Couldn't send the answer",
  });
}
