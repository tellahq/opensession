import type {
  EmojiCatalogPayload,
  EmojiCategoryId,
} from "../../shared/slack-emoji";
import { EMOJI_CATEGORIES, emojiByChar, type EmojiEntry } from "./emoji";

/**
 * The emoji picker's catalog: Slack's full standard set in Slack's
 * categories, then the workspace's custom emoji. Until the server's copy
 * arrives, the composer's hand-picked list stands in, so the picker never
 * opens empty.
 */

export interface PickerEmoji extends EmojiEntry {
  /** The Unicode name, searched as keywords ("thumbs up sign"). */
  words?: string;
  /** Skin tones 1 to 5 (Slack's skin-tone-2 … 6). */
  tones?: string[];
}

export interface PickerCategory {
  id: EmojiCategoryId;
  label: string;
  entries: PickerEmoji[];
}

export interface EmojiCatalog {
  categories: PickerCategory[];
  /** Every name and alias → its emoji. */
  byName: Map<string, PickerEmoji>;
  all: PickerEmoji[];
}

export const CATEGORY_LABEL: Record<EmojiCategoryId, string> = {
  people: "Smileys & people",
  nature: "Animals & nature",
  food: "Food & drink",
  activities: "Activities",
  travel: "Travel & places",
  objects: "Objects",
  symbols: "Symbols",
  flags: "Flags",
  custom: "Custom",
};

function indexed(categories: PickerCategory[]): EmojiCatalog {
  const all = categories.flatMap((category) => category.entries);
  const byName = new Map<string, PickerEmoji>();
  for (const entry of all) byName.set(entry.name, entry);
  // Aliases after names, so an alias never shadows another emoji's name.
  for (const entry of all)
    for (const alias of entry.alias ?? [])
      if (!byName.has(alias) && /^[a-z0-9_+-]+$/.test(alias))
        byName.set(alias, entry);
  return { categories, byName, all };
}

/** The hand-picked list, for the moment before the full set loads. */
export function fallbackCatalog(): EmojiCatalog {
  return indexed(
    EMOJI_CATEGORIES.map((category) => ({
      id: category.id,
      label: category.label,
      entries: category.entries,
    })),
  );
}

export function buildCatalog(payload: EmojiCatalogPayload): EmojiCatalog {
  const categories: PickerCategory[] = payload.standard.map((category) => ({
    id: category.id,
    label: CATEGORY_LABEL[category.id],
    entries: category.entries.map((wire) => {
      // The hand-picked list's extra words ("lgtm", "done") still find it.
      const extra = emojiByChar(wire.c)?.alias ?? [];
      const alias = [...(wire.a ?? []), ...extra];
      const entry: PickerEmoji = { name: wire.n, char: wire.c };
      if (alias.length) entry.alias = alias;
      if (wire.w) entry.words = wire.w;
      if (wire.t?.length === 5) entry.tones = wire.t;
      return entry;
    }),
  }));
  if (payload.custom.length)
    categories.push({
      id: "custom",
      label: CATEGORY_LABEL.custom,
      entries: payload.custom.map((wire) => ({
        name: wire.n,
        char: "",
        url: wire.u,
      })),
    });
  return indexed(categories);
}

/**
 * Search, best first: the exact name, names that start with the query,
 * names that contain it, other short names and words, then words anywhere
 * in the Unicode name. A leading or trailing ":" is ignored.
 */
export function searchCatalog(
  catalog: EmojiCatalog,
  query: string,
): PickerEmoji[] {
  const q = query.trim().toLowerCase().replace(/^:|:$/g, "");
  if (!q) return [];
  const tiers: PickerEmoji[][] = [[], [], [], [], [], []];
  const exact = catalog.byName.get(q);
  for (const entry of catalog.all) {
    if (entry === exact) continue;
    const tier = entry.name.startsWith(q)
      ? 1
      : entry.name.includes(q)
        ? 2
        : entry.alias?.some((alias) => alias.startsWith(q))
          ? 3
          : entry.words?.split(" ").some((word) => word.startsWith(q))
            ? 4
            : entry.alias?.some((alias) => alias.includes(q)) ||
                entry.words?.includes(q)
              ? 5
              : -1;
    if (tier > 0) tiers[tier]!.push(entry);
  }
  if (exact) tiers[0]!.push(exact);
  return tiers.flat();
}

/** The emoji in the person's skin tone (0 is the default yellow): Slack's
 *  `name::skin-tone-N` and the toned character. */
export function withTone(entry: PickerEmoji, tone: number): PickerEmoji {
  const char = tone > 0 ? entry.tones?.[tone - 1] : undefined;
  if (!char) return entry;
  return { ...entry, name: `${entry.name}::skin-tone-${tone + 1}`, char };
}

/** The hand in each tone, for the tone choice. */
export const TONE_HANDS = [
  "✋",
  "✋\u{1F3FB}",
  "✋\u{1F3FC}",
  "✋\u{1F3FD}",
  "✋\u{1F3FE}",
  "✋\u{1F3FF}",
];

/** What the composer inserts: the character, or a custom emoji's
 *  `:name:` (with a space, so the finished code is not offered again). */
export function emojiText(entry: EmojiEntry): string {
  return entry.url ? `:${entry.name}: ` : entry.char;
}

/** Composer `:` suggestions: the hand-picked list's ranking first, then the
 *  full set and custom emoji, up to `limit`. */
export function composerEmojiMatches(
  catalog: EmojiCatalog | null,
  curated: EmojiEntry[],
  query: string,
  limit: number,
): EmojiEntry[] {
  const out = [...curated];
  const seen = new Set(out.map((entry) => entry.char || entry.name));
  if (catalog)
    for (const entry of searchCatalog(catalog, query)) {
      if (out.length >= limit) break;
      const key = entry.char || entry.name;
      if (seen.has(key)) continue;
      seen.add(key);
      out.push(entry);
    }
  return out.slice(0, limit);
}
