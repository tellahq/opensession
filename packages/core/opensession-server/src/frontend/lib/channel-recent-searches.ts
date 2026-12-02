// The person's recent Channels searches, shown on an empty Search page as
// Slack shows them. This browser's, per signed-in person.

import { useSyncExternalStore } from "react";
import { z } from "zod";
import { getCurrentUser } from "../components/UserPicker";
import { withRecentSearch } from "./channel-search";

const CHANGE_EVENT = "opensession-channel-recent-searches-changed";
const storageKey = () =>
  `opensession-channel-recent-searches:${getCurrentUser()}`;
const listSchema = z.array(z.string());

let cachedRaw: string | null = null;
let cached: string[] = [];

function read(): string[] {
  let raw: string | null = null;
  try {
    raw = localStorage.getItem(storageKey());
  } catch {}
  if (raw !== cachedRaw) {
    cachedRaw = raw;
    cached = decode(raw);
  }
  return cached;
}

function decode(raw: string | null): string[] {
  if (!raw) return [];
  try {
    const parsed = listSchema.safeParse(JSON.parse(raw));
    return parsed.success ? parsed.data : [];
  } catch {
    return [];
  }
}

function write(list: string[]) {
  try {
    if (list.length) localStorage.setItem(storageKey(), JSON.stringify(list));
    else localStorage.removeItem(storageKey());
  } catch {}
  window.dispatchEvent(new Event(CHANGE_EVENT));
}

function subscribe(listener: () => void) {
  window.addEventListener(CHANGE_EVENT, listener);
  return () => window.removeEventListener(CHANGE_EVENT, listener);
}

export function useRecentSearches(): string[] {
  return useSyncExternalStore(subscribe, read, () => cached);
}

export function rememberSearch(query: string): void {
  const next = withRecentSearch(read(), query);
  if (next.join("\n") !== read().join("\n")) write(next);
}

export function clearRecentSearches(): void {
  write([]);
}
