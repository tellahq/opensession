import { useSyncExternalStore } from "react";
import { isApple } from "../lib/platform";

/**
 * Whether the shortcut modifier (⌘ on Apple, Ctrl elsewhere) is held on its
 * own, so controls can show their shortcuts while you look for one. One set
 * of window listeners for every subscriber, attached while anyone listens.
 * Another key pressed with it is a chord, not a look, so the hints drop.
 */
let held = false;
const listeners = new Set<() => void>();

function set(next: boolean) {
  if (held === next) return;
  held = next;
  for (const listener of listeners) listener();
}

const modifierKey = isApple ? "Meta" : "Control";
const onKeyDown = (event: KeyboardEvent) =>
  set(event.key === modifierKey && !event.shiftKey && !event.altKey);
const onKeyUp = (event: KeyboardEvent) => {
  if (event.key === modifierKey) set(false);
};
const onBlur = () => set(false);

function subscribe(listener: () => void) {
  if (listeners.size === 0) {
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("keyup", onKeyUp);
    window.addEventListener("blur", onBlur);
  }
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
    if (listeners.size > 0) return;
    window.removeEventListener("keydown", onKeyDown);
    window.removeEventListener("keyup", onKeyUp);
    window.removeEventListener("blur", onBlur);
    held = false;
  };
}

export function useModifierHeld(): boolean {
  return useSyncExternalStore(
    subscribe,
    () => held,
    () => false,
  );
}
