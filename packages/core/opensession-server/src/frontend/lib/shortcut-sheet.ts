// The ⌘/ shortcut sheet is App state (useAppViewState); a menu far from it
// opens it through this browser-local event instead of a prop chain.
const OPEN_EVENT = "opensession:shortcut-sheet-open";

export function openShortcutSheet(): void {
  window.dispatchEvent(new Event(OPEN_EVENT));
}

export function onOpenShortcutSheet(open: () => void): () => void {
  window.addEventListener(OPEN_EVENT, open);
  return () => window.removeEventListener(OPEN_EVENT, open);
}
