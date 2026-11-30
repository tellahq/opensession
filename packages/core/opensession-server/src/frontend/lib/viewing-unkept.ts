// The open session when it is not in your sidebar (a teammate's session, or
// one you hid), and how to keep it there. The focused viewer publishes it and
// the sidebar shows it as a Viewing row with the add mark, so Add to sidebar
// lives where the sidebar is rather than in the session header.

import { useSyncExternalStore } from "react";
import type { UnifiedSession } from "./types";

export type ViewingUnkept = {
  session: UnifiedSession;
  keep: () => void;
};

let current: ViewingUnkept | null = null;
const listeners = new Set<() => void>();

function emit() {
  for (const listener of listeners) listener();
}

export function setViewingUnkept(next: ViewingUnkept) {
  current = next;
  emit();
}

/** Clears only the entry the caller set, so a newly focused viewer's entry
 *  survives the previous one's cleanup. */
export function clearViewingUnkept(sessionId: string) {
  if (current?.session.id !== sessionId) return;
  current = null;
  emit();
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function useViewingUnkept(): ViewingUnkept | null {
  return useSyncExternalStore(
    subscribe,
    () => current,
    () => null,
  );
}
