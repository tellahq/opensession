// Unsent messages in the Channels place, one per conversation and thread.
// Slack keeps its own drafts behind an API only its client may call, so
// these are Open Session's: whatever you leave in a message box stays there
// when you move on, and Drafts & sent lists it until you send or delete it.
// Kept per signed-in person in localStorage, and synced through a ui-pref so
// a draft started on one device is there on the next, as in Slack: the
// whole list, the newer copy winning.

import { useEffect, useSyncExternalStore } from "react";
import { fetchUiPrefs, saveUiPrefsApi } from "./api";
import { getCurrentUser } from "../components/UserPicker";
import {
  decodeDrafts,
  decodeSynced,
  draftKey,
  DRAFTS_PREF,
  encodeSynced,
  type ChannelDraft,
} from "./channel-draft-model";

export { draftKey, type ChannelDraft } from "./channel-draft-model";

const CHANGE_EVENT = "opensession-channel-drafts-changed";
const storageKey = () => `opensession-channel-drafts:${getCurrentUser()}`;

let cachedRaw: string | null = null;
let cached: ChannelDraft[] = [];

function readAll(): ChannelDraft[] {
  let raw: string | null = null;
  try {
    raw = localStorage.getItem(storageKey());
  } catch {}
  if (raw !== cachedRaw) {
    cachedRaw = raw;
    cached = decodeDrafts(raw);
  }
  return cached;
}

/** When this browser's list last changed, in ms. */
const changedKey = () => `opensession-channel-drafts-at:${getCurrentUser()}`;

function changedAt(): number {
  try {
    return Number(localStorage.getItem(changedKey())) || 0;
  } catch {
    return 0;
  }
}

function writeAll(drafts: ChannelDraft[], at = Date.now()) {
  try {
    if (drafts.length)
      localStorage.setItem(storageKey(), JSON.stringify(drafts));
    else localStorage.removeItem(storageKey());
    localStorage.setItem(changedKey(), String(at));
  } catch {}
  window.dispatchEvent(new Event(CHANGE_EVENT));
}

// Typing changes the list on every key: send it once the typing settles.
const PUSH_AFTER_MS = 2000;
let pushTimer: ReturnType<typeof setTimeout> | undefined;

function schedulePush() {
  clearTimeout(pushTimer);
  pushTimer = setTimeout(push, PUSH_AFTER_MS);
}

function push() {
  const user = getCurrentUser();
  const value = encodeSynced(readAll(), changedAt());
  void saveUiPrefsApi(user, { [DRAFTS_PREF]: value }).catch(() => {});
}

/** Take the server's list when it is newer; send ours when it is. */
async function pull() {
  const user = getCurrentUser();
  const prefs = await fetchUiPrefs(user).catch(() => null);
  if (!prefs || user !== getCurrentUser()) return;
  const server = decodeSynced(prefs[DRAFTS_PREF]);
  const local = changedAt();
  if (server && server.at > local) writeAll(server.drafts, server.at);
  // A list the server has never had goes up too.
  else if (local > (server?.at ?? -1)) schedulePush();
}

/** Keep drafts in step with other devices while Channels is open: on
 *  opening, and each time the window comes back. */
export function useDraftSync(): void {
  useEffect(() => {
    void pull();
    const onFocus = () => {
      if (document.visibilityState === "visible") void pull();
    };
    window.addEventListener("focus", onFocus);
    document.addEventListener("visibilitychange", onFocus);
    return () => {
      window.removeEventListener("focus", onFocus);
      document.removeEventListener("visibilitychange", onFocus);
    };
  }, []);
}

function subscribe(listener: () => void) {
  const onStorage = (event: StorageEvent) => {
    if (event.key === storageKey()) listener();
  };
  window.addEventListener(CHANGE_EVENT, listener);
  window.addEventListener("storage", onStorage);
  return () => {
    window.removeEventListener(CHANGE_EVENT, listener);
    window.removeEventListener("storage", onStorage);
  };
}

/** Every unsent message, newest first. */
export function useChannelDrafts(): ChannelDraft[] {
  return useSyncExternalStore(subscribe, readAll, () => cached);
}

export function readDraft(
  channelId: string,
  thread?: string,
): ChannelDraft | undefined {
  const key = draftKey(channelId, thread);
  return readAll().find(
    (draft) => draftKey(draft.channelId, draft.thread) === key,
  );
}

/** Keep what is in a message box, or forget it once it is empty. */
export function saveDraft(
  channelId: string,
  thread: string | undefined,
  text: string,
  mentions: ReadonlyMap<string, string>,
): void {
  const key = draftKey(channelId, thread);
  const rest = readAll().filter(
    (draft) => draftKey(draft.channelId, draft.thread) !== key,
  );
  if (!text.trim()) {
    if (rest.length !== readAll().length) {
      writeAll(rest);
      schedulePush();
    }
    return;
  }
  const draft: ChannelDraft = {
    channelId,
    text,
    at: Date.now(),
    mentions: [...mentions],
  };
  if (thread) draft.thread = thread;
  writeAll([draft, ...rest]);
  schedulePush();
}

export function deleteDraft(channelId: string, thread?: string): void {
  saveDraft(channelId, thread, "", new Map());
}
