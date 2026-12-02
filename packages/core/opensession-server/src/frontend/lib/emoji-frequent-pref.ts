// The person's recent emoji picks (Channels' emoji picker, quick reactions
// and `:` shortcodes), kept as a per-user pref so "Frequently used" follows
// them across devices. Stored as space-separated names, newest first; the
// ranking lives in lib/emoji-frequent.

import { useSyncExternalStore } from "react";
import type { EmojiEntry } from "./emoji";
import { parseHistory, recordUse } from "./emoji-frequent";
import * as userPref from "./user-pref";
import { isSkinTone, type SkinTone } from "./emoji-skin";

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

const skinPref = userPref.makeUserPref<SkinTone>({
  localKey: "opensession-emoji-skin-tone",
  prefKey: "emoji-skin-tone",
  changeEvent: "opensession-emoji-skin-tone-changed",
  defaultValue: 1,
  perUser: true,
  decode: (v) => {
    const tone = Number(v);
    return isSkinTone(tone) ? tone : null;
  },
  encode: (v) => String(v),
});

/** The skin tone the emoji picker applies, Slack's 1 (default) to 6. */
export function useSkinTone(): SkinTone {
  return useSyncExternalStore(skinPref.onChanged, skinPref.get, () => 1);
}

export function setSkinTone(tone: SkinTone) {
  skinPref.set(tone);
}
