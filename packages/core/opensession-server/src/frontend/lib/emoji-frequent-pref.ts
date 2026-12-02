// The person's recent emoji picks (Channels' emoji picker, quick reactions
// and `:` shortcodes), kept as a per-user pref so "Frequently used" follows
// them across devices. Stored as space-separated names, newest first; the
// ranking lives in lib/emoji-frequent.

import { useSyncExternalStore } from "react";
import type { EmojiEntry } from "./emoji";
import { parseHistory, recordUse } from "./emoji-frequent";
import * as userPref from "./user-pref";

const pref = userPref.makeUserPref<string>({
  localKey: "opensession-emoji-recent",
  prefKey: "emoji-recent",
  changeEvent: "opensession-emoji-recent-changed",
  defaultValue: "",
  perUser: true,
  decode: (v) => v ?? null,
  encode: (v) => v,
});

/** Count one use of an emoji toward Frequently used. */
export function noteEmojiUse(entry: EmojiEntry) {
  pref.set(recordUse(parseHistory(pref.get()), entry.name).join(" "));
}

/** The raw history string: a primitive, so the snapshot stays stable. */
export function useEmojiHistory(): string {
  return useSyncExternalStore(pref.onChanged, pref.get, () => "");
}
