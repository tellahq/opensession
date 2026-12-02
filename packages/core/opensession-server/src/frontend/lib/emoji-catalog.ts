// The emoji picker's catalog, fetched once per page from /api/slack/emoji and
// shared by every picker and the Channels composer. Until it arrives (or if
// it fails), the hand-picked list stands in; a failure retries on the next
// load call.

import { useSyncExternalStore } from "react";
import { fetchEmojiCatalog } from "./api/slack-channels";
import {
  buildCatalog,
  fallbackCatalog,
  type EmojiCatalog,
} from "./emoji-catalog-model";

const fallback = fallbackCatalog();
let loaded: EmojiCatalog | null = null;
let loading = false;
const listeners = new Set<() => void>();

/** Start loading the full catalog if it has not been. */
export function loadEmojiCatalog() {
  if (loaded || loading) return;
  loading = true;
  void fetchEmojiCatalog()
    .then((payload) => {
      loaded = buildCatalog(payload);
      for (const listener of listeners) listener();
    })
    .catch(() => {})
    .finally(() => {
      loading = false;
    });
}

/** The full catalog once loaded, else null. */
export function peekEmojiCatalog(): EmojiCatalog | null {
  return loaded;
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** The full catalog, or the hand-picked stand-in while it loads. */
export function useEmojiCatalog(): EmojiCatalog {
  return useSyncExternalStore(
    subscribe,
    () => loaded ?? fallback,
    () => fallback,
  );
}
