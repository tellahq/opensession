import { emojiByName, type EmojiEntry } from "./emoji";

/**
 * Frequently used emoji, as the top of Slack's picker shows them. The history
 * is your latest picks, newest first, duplicates kept; ranking counts them,
 * so an emoji you use a lot stays up even after a few others, and a tie goes
 * to the one used last. Until you have picked enough, Slack's own defaults
 * fill the rest.
 */

/** How many recent picks the ranking looks at. */
export const FREQUENT_HISTORY = 60;

/** Slack's starting set, for a picker with no history yet. */
export const FREQUENT_DEFAULTS = [
  "thumbsup",
  "white_check_mark",
  "eyes",
  "joy",
  "heart",
  "tada",
  "pray",
  "raised_hands",
  "fire",
  "100",
  "rocket",
  "smile",
  "clap",
  "muscle",
  "thinking",
  "wave",
  "slightly_smiling_face",
  "sparkles",
];

export function parseHistory(raw: string): string[] {
  return raw.split(" ").filter((name) => !!emojiByName(name));
}

/** The history after one more pick. */
export function recordUse(history: string[], name: string): string[] {
  return [name, ...history].slice(0, FREQUENT_HISTORY);
}

export function frequentEmoji(
  history: string[],
  limit: number,
  /** The workspace's own emoji, so the ones you use count too. */
  custom: readonly EmojiEntry[] = [],
): EmojiEntry[] {
  const customByName = new Map(custom.map((entry) => [entry.name, entry]));
  const count = new Map<string, number>();
  const firstSeen = new Map<string, number>();
  history.forEach((name, index) => {
    count.set(name, (count.get(name) ?? 0) + 1);
    if (!firstSeen.has(name)) firstSeen.set(name, index);
  });
  const ranked = [...count.keys()].sort(
    (a, b) =>
      count.get(b)! - count.get(a)! || firstSeen.get(a)! - firstSeen.get(b)!,
  );
  const names = [
    ...ranked,
    ...FREQUENT_DEFAULTS.filter((name) => !count.has(name)),
  ];
  return names
    .map((name) => emojiByName(name) ?? customByName.get(name))
    .filter((entry): entry is EmojiEntry => !!entry)
    .slice(0, limit);
}
