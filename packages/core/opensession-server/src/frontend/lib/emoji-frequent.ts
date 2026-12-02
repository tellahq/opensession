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
  // Kept as stored: a name may be a workspace emoji or one from the full
  // set; frequentEmoji skips what it cannot resolve.
  return raw.split(" ").filter(Boolean);
}

/** The history after one more pick. */
export function recordUse(history: string[], name: string): string[] {
  return [name, ...history].slice(0, FREQUENT_HISTORY);
}

/**
 * The most used first, padded with the defaults. `custom` is the workspace's
 * own emoji, so the ones you use count too; `lookup` resolves the rest (the
 * picker passes the full standard set). Names neither knows are skipped, and
 * two names of one emoji (`+1`, `thumbsup`) count together.
 */
export function frequentEmoji(
  history: string[],
  limit: number,
  custom: readonly EmojiEntry[] = [],
  lookup: (name: string) => EmojiEntry | undefined = emojiByName,
): EmojiEntry[] {
  const customByName = new Map(custom.map((entry) => [entry.name, entry]));
  const resolve = (name: string) => lookup(name) ?? customByName.get(name);
  const count = new Map<EmojiEntry, number>();
  history.forEach((name) => {
    const entry = resolve(name);
    // Map order is first use, which is the newest: the tie-break.
    if (entry) count.set(entry, (count.get(entry) ?? 0) + 1);
  });
  const ranked = [...count.keys()].sort(
    (a, b) => count.get(b)! - count.get(a)!,
  );
  for (const name of FREQUENT_DEFAULTS) {
    const entry = resolve(name);
    if (entry && !count.has(entry)) {
      count.set(entry, 0);
      ranked.push(entry);
    }
  }
  return ranked.slice(0, limit);
}
