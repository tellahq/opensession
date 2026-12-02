/**
 * The emoji picker's full standard set on the wire, in Slack's picker
 * categories (the workspace's own emoji come from /api/slack/emoji). Short
 * keys, because the list is ~1,900 rows.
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
}

export interface EmojiCatalogPayload {
  standard: { id: EmojiCategoryId; entries: WireEmoji[] }[];
}
