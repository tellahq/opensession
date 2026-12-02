// The workspace's own emoji for the picker: read once per page load, shared
// by every picker. Failure leaves the list empty, so the picker shows only
// the standard set.
import { useSyncExternalStore } from "react";
import { fetchCustomEmoji } from "./api/slack-channels";
import type { EmojiEntry } from "./emoji";

let entries: readonly EmojiEntry[] = [];
let asked = false;
const listeners = new Set<() => void>();

/** Picker entries for a workspace's emoji: typed as ":name:". */
export function customEntries(
  list: readonly { name: string; url: string }[],
): EmojiEntry[] {
  return list.map(({ name, url }) => ({ name, char: `:${name}:`, url }));
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  if (!asked) {
    asked = true;
    void fetchCustomEmoji()
      .then((list) => {
        entries = customEntries(list);
        for (const notify of listeners) notify();
      })
      .catch(() => {});
  }
  return () => listeners.delete(listener);
}

export function useCustomEmoji(): readonly EmojiEntry[] {
  return useSyncExternalStore(
    subscribe,
    () => entries,
    () => entries,
  );
}
