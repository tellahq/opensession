import { useState, useSyncExternalStore } from "react";

/**
 * Whether the person is dragging a shell edge (the sidebar or the side panel)
 * right now.
 *
 * Layout that switches at a width, like the workspace summary card hiding
 * when the pane gets too narrow for it, would otherwise flip back and forth
 * every time the pointer wobbles across that width.
 */
let active = 0;
const listeners = new Set<() => void>();

function notify() {
  for (const listener of listeners) listener();
}

/** Marks a resize drag as running until the returned function is called. */
export function beginShellResize(): () => void {
  active += 1;
  if (active === 1) notify();
  let ended = false;
  return () => {
    if (ended) return;
    ended = true;
    active = Math.max(0, active - 1);
    if (active === 0) notify();
  };
}

/** Whether a shell edge drag is running, for code outside React. */
export function isShellResizing(): boolean {
  return active > 0;
}

/** Hears the drag start and end. Returns the unsubscribe. */
export function subscribeShellResize(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

const subscribe = subscribeShellResize;

export function useShellResizing(): boolean {
  return useSyncExternalStore(
    subscribe,
    () => active > 0,
    () => false,
  );
}

/**
 * `room` as it should show while a shell edge is dragged: losing room applies
 * at once, so nothing is drawn where it no longer fits, but getting it back
 * waits for the drop. Something that hid mid-drag comes back once, on release,
 * instead of every time the pointer crosses its width.
 */
export function useRoomAfterResize(room: boolean): boolean {
  const resizing = useShellResizing();
  const [shown, setShown] = useState(room);
  const next = room && resizing ? shown : room;
  if (next !== shown) setShown(next);
  return next;
}
