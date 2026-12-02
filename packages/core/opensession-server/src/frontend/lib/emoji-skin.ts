// Slack's skin tones: 1 is the default yellow, 2 to 6 the Fitzpatrick
// modifiers. Only emoji whose first character takes a modifier change; the
// name gains Slack's "::skin-tone-N" suffix, as in its reactions.

import type { EmojiEntry } from "./emoji";

export type SkinTone = 1 | 2 | 3 | 4 | 5 | 6;

export const SKIN_TONES: readonly SkinTone[] = [1, 2, 3, 4, 5, 6];

const MODIFIER_BASE = /^\p{Emoji_Modifier_Base}/u;

export function isSkinTone(value: number): value is SkinTone {
  return Number.isInteger(value) && value >= 1 && value <= 6;
}

/** The character with the tone applied after its first code point. */
export function tonedChar(char: string, tone: SkinTone): string {
  if (tone === 1 || !MODIFIER_BASE.test(char)) return char;
  const first = String.fromCodePoint(char.codePointAt(0)!);
  // A variation selector after the base gives way to the modifier.
  const rest = char.slice(first.length).replace(/^️/, "");
  return first + String.fromCodePoint(0x1f3fb + tone - 2) + rest;
}

/** The entry as picked with a tone: unchanged when it takes none. */
export function withSkinTone(entry: EmojiEntry, tone: SkinTone): EmojiEntry {
  if (entry.url) return entry;
  const char = tonedChar(entry.char, tone);
  if (char === entry.char) return entry;
  return { ...entry, char, name: `${entry.name}::skin-tone-${tone}` };
}

/** The raised hand in each tone, for the picker's tone choice. */
export const TONE_SAMPLE = "✋";
