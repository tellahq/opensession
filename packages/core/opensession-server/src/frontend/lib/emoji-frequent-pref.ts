// The person's recent emoji picks (Channels' emoji picker, quick reactions
// and `:` shortcodes), kept as a per-user pref so "Frequently used" follows
// them across devices. Stored as space-separated names, newest first; the
// ranking lives in lib/emoji-frequent.

import { useSyncExternalStore } from "react";
import type { EmojiEntry } from "./emoji";
import { frequentEmoji, parseHistory, recordUse } from "./emoji-frequent";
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

const noServerHistory = () => "";
const unsubscribed = () => () => {};

/**
 * The raw history string: a primitive, so the snapshot stays stable. With
 * `live` false it still reads the current history on every render but does
 * not re-render on a pick: a closed picker on every message shows none of
 * it.
 */
export function useEmojiHistory(live = true): string {
  return useSyncExternalStore(
    live ? pref.onChanged : unsubscribed,
    pref.get,
    noServerHistory,
  );
}

const topCache = new Map<
  number,
  { raw: string; custom: readonly EmojiEntry[]; top: EmojiEntry[] }
>();

function topSnapshot(
  limit: number,
  custom: readonly EmojiEntry[],
  raw: string,
): EmojiEntry[] {
  const cached = topCache.get(limit);
  if (cached?.raw === raw && cached.custom === custom) return cached.top;
  const next = frequentEmoji(parseHistory(raw), limit, custom);
  const same =
    cached?.custom === custom &&
    cached.top.length === next.length &&
    cached.top.every((entry, index) => entry === next[index]);
  const top = same ? cached.top : next;
  topCache.set(limit, { raw, custom, top });
  return top;
}

/** Your `limit` most used emoji: the same array until they change. */
export function topEmoji(
  limit: number,
  custom: readonly EmojiEntry[],
): EmojiEntry[] {
  return topSnapshot(limit, custom, pref.get());
}

/**
 * Your `limit` most used emoji, as the hover bar on every message shows
 * them. A pick that leaves them as they were re-renders none of those bars.
 */
export function useTopEmoji(
  limit: number,
  custom: readonly EmojiEntry[],
): EmojiEntry[] {
  return useSyncExternalStore(
    pref.onChanged,
    () => topEmoji(limit, custom),
    () => topSnapshot(limit, custom, ""),
  );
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
