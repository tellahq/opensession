// The Desk: your standing coordinator session, pinned at the top of the
// sessions list. The server owns one per person (src/server/desk.ts) and
// creates it on first use, so the row asks for it only when it is opened.

import { useSyncExternalStore } from "react";
import { z } from "zod";
import { getCurrentUser } from "../components/UserPicker";
import { request } from "./api/request";
import { DeskTextNavigationClient } from "./desk-text-navigation-client";
import type { UnifiedSession } from "./types";

const ensureResponseSchema = z.object({ sessionId: z.string().min(1) });

/** What opening the Desk needs: its id, and the session itself when the
 *  server sent it, so the app can show it without waiting for the list
 *  (the list leaves the Desk out). */
export interface DeskHandle {
  id: string;
  session: UnifiedSession | null;
}

// Held for the page's life only: a stored id could name another account's
// Desk after a sign-in switch. The list learns it again from the first
// session it sees marked `desk`, or from opening the row.
let deskId: string | null = null;
let resolved: { user: string; handle: DeskHandle } | null = null;
let pending: Promise<DeskHandle> | null = null;
const listeners = new Set<() => void>();

function remember(id: string) {
  if (id === deskId) return;
  deskId = id;
  for (const listener of listeners) listener();
}

/**
 * The Desk session, creating it the first time. The first answer is kept for
 * the page, so every later open is immediate; a sign-in switch asks again.
 */
export function ensureDesk(): Promise<DeskHandle> {
  const user = getCurrentUser();
  if (resolved?.user === user) return Promise.resolve(resolved.handle);
  pending ??= request<{ session?: UnifiedSession | null }>("/desk/ensure", {
    method: "POST",
    body: { user },
    label: "Couldn't open the Desk",
  })
    .then((body) => {
      const { sessionId } = ensureResponseSchema.parse(body);
      const handle: DeskHandle = {
        id: sessionId,
        session: body.session?.id === sessionId ? body.session : null,
      };
      resolved = { user, handle };
      remember(sessionId);
      return handle;
    })
    .finally(() => {
      pending = null;
    });
  return pending;
}

/** Start resolving the Desk before it is opened (the row's hover), so the
 *  click navigates at once. A failure here is left to the click to report. */
export function warmDesk() {
  ensureDesk().catch(() => {});
}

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

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** The Desk id this page has seen, or null before it has seen one. */
export function useDeskId(): string | null {
  return useSyncExternalStore(
    subscribe,
    () => deskId,
    () => null,
  );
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
  question: z.object({ text: z.string() }).optional(),
  pr: z.object({ number: z.number() }).optional(),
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
): Promise<DeskBoardState> {
  const user = encodeURIComponent(getCurrentUser());
  const body = await request<unknown>(`/desk/state?user=${user}`, {
    signal,
    label: "Couldn't load your sessions",
  });
  const state = deskStateSchema.parse(body);
  lastState = { user: getCurrentUser(), state };
  return state;
}

let lastState: { user: string; state: DeskBoardState } | null = null;

/** The board as last loaded on this page, so a reopened Desk paints it at
 *  once while the fresh copy loads. */
export function lastDeskState(): DeskBoardState | null {
  return lastState?.user === getCurrentUser() ? lastState.state : null;
}
