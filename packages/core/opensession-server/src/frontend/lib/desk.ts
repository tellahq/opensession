// The Desk: your standing coordinator session, pinned at the top of the
// sessions list. The server owns one per person (src/server/desk.ts) and
// creates it on first use, so the row asks for it only when it is opened.

import { useSyncExternalStore } from "react";
import { z } from "zod";
import { getCurrentUser } from "../components/UserPicker";
import { request } from "./api/request";
import { DeskTextNavigationClient } from "./desk-text-navigation-client";

const ensureResponseSchema = z.object({ sessionId: z.string().min(1) });

// Held for the page's life only: a stored id could name another account's
// Desk after a sign-in switch. The list learns it again from the first
// session it sees marked `desk`, or from opening the row.
let deskId: string | null = null;
let pending: Promise<string> | null = null;
const listeners = new Set<() => void>();

function remember(id: string) {
  if (id === deskId) return;
  deskId = id;
  for (const listener of listeners) listener();
}

/** The Desk session's id, creating the session the first time. */
export function ensureDesk(): Promise<string> {
  pending ??= request<unknown>("/desk/ensure", {
    method: "POST",
    body: { user: getCurrentUser() },
    label: "Couldn't open the Desk",
  })
    .then((body) => {
      const { sessionId } = ensureResponseSchema.parse(body);
      remember(sessionId);
      return sessionId;
    })
    .finally(() => {
      pending = null;
    });
  return pending;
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
