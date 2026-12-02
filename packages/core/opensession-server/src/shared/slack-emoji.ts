/**
 * The emoji picker's catalog on the wire: Slack's standard emoji in Slack's
 * picker categories, plus the workspace's custom emoji. Short keys, because
 * the standard list is ~1,900 rows.
 */

export type EmojiCategoryId =
  | "people"
  | "nature"
  | "food"
  | "activities"
  | "travel"
  | "objects"
  | "symbols"
  | "flags"
  | "custom";

export interface WireEmoji {
  /** Slack short name (`+1`). */
  n: string;
  /** The character. */
  c: string;
  /** Other short names (`thumbsup`). */
  a?: string[];
  /** The Unicode name in lower case, searched as keywords. */
  w?: string;
  /** Skin tones 2 to 6 (Slack's `skin-tone-2` … `skin-tone-6`), in order. */
  t?: string[];
}

export interface WireCustomEmoji {
  n: string;
  /** Image URL. */
  u: string;
}

export interface EmojiCatalogPayload {
  standard: { id: EmojiCategoryId; entries: WireEmoji[] }[];
  custom: WireCustomEmoji[];
}
