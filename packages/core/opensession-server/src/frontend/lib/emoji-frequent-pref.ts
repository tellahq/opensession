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

const tonePref = userPref.makeUserPref<number>({
  localKey: "opensession-emoji-tone",
  prefKey: "emoji-tone",
  changeEvent: "opensession-emoji-tone-changed",
  defaultValue: 0,
  perUser: true,
  decode: (v) => (v && /^[0-5]$/.test(v) ? Number(v) : null),
  encode: (v) => String(v),
});

export const setEmojiTone = tonePref.set;

/** The skin tone, 0 (default yellow) to 5, as Slack's picker keeps it. */
export function useEmojiTone(): number {
  return useSyncExternalStore(tonePref.onChanged, tonePref.get, () => 0);
}

/** The raw history string: a primitive, so the snapshot stays stable. */
export function useEmojiHistory(): string {
  return useSyncExternalStore(pref.onChanged, pref.get, () => "");
}
