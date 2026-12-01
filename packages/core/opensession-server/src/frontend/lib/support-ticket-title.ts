/**
 * The open ticket's subject, for the phone's top bar.
 *
 * On a phone the Support page gives the screen to the conversation, so the
 * ticket is named in the app's own bar beside Back rather than by a heading
 * over the thread. The bar (AppMobileHeader) and the ticket (ConversationPane)
 * are rendered far apart, and only the ticket knows its subject once Plain
 * answers, so it hands the subject over here.
 */

import { useSyncExternalStore } from "react";

let title = "";
const listeners = new Set<() => void>();

/** Name the open ticket, or clear it with "" when it closes. */
export function setSupportTicketTitle(next: string) {
  if (next === title) return;
  title = next;
  for (const listener of listeners) listener();
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

const get = () => title;

export function useSupportTicketTitle(): string {
  return useSyncExternalStore(subscribe, get, get);
}
