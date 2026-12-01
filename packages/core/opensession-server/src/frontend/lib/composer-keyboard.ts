import { useSyncExternalStore } from "react";

/**
 * Whether the on-screen keyboard is up: `body.kb-open`, which the app sets
 * from input focus (useAppDocumentInteractions). A surface that has to give
 * the keyboard room (the new-session sheet's height cap, its footer's
 * safe-area pad) reads it here, since a StyleX style cannot reach an ancestor
 * class it does not own.
 */
function subscribe(onChange: () => void): () => void {
  const observer = new MutationObserver(onChange);
  observer.observe(document.body, {
    attributes: true,
    attributeFilter: ["class"],
  });
  return () => observer.disconnect();
}

function keyboardOpen(): boolean {
  return document.body.classList.contains("kb-open");
}

export function useKeyboardOpen(): boolean {
  return useSyncExternalStore(subscribe, keyboardOpen, () => false);
}
