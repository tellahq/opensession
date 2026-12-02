import type {
  EmojiCatalogPayload,
  EmojiCategoryId,
} from "../../shared/slack-emoji";
import { EMOJI_CATEGORIES, emojiByChar, type EmojiEntry } from "./emoji";

/**
 * The emoji picker's catalog: Slack's full standard set in Slack's
 * categories. Until the server's copy arrives, the composer's hand-picked
 * list stands in, so the picker never opens empty. The workspace's own
 * emoji come separately (lib/custom-emoji) and are passed in where needed.
 */

export interface PickerEmoji extends EmojiEntry {
  /** The Unicode name, searched as keywords ("thumbs up sign"). */
  words?: string;
}

export interface PickerCategory {
  id: EmojiCategoryId;
  label: string;
  entries: readonly PickerEmoji[];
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
  return indexed(
    payload.standard.map((category) => ({
      id: category.id,
      label: CATEGORY_LABEL[category.id],
      entries: category.entries.map((wire) => {
        // The hand-picked list's extra words ("lgtm", "done") still find it.
        const extra = emojiByChar(wire.c)?.alias ?? [];
        const alias = [...(wire.a ?? []), ...extra];
        const entry: PickerEmoji = { name: wire.n, char: wire.c };
        if (alias.length) entry.alias = alias;
        if (wire.w) entry.words = wire.w;
        return entry;
      }),
    })),
  );
}

/**
 * Search the catalog and the workspace's emoji, best first: the exact name,
 * names that start with the query, names that contain it, other short names
 * and words, then words anywhere in the Unicode name. A leading or trailing
 * ":" is ignored.
 */
export function searchCatalog(
  catalog: EmojiCatalog,
  query: string,
  custom: readonly EmojiEntry[] = [],
): PickerEmoji[] {
  const q = query.trim().toLowerCase().replace(/^:|:$/g, "");
  if (!q) return [];
  const tiers: PickerEmoji[][] = [[], [], [], [], [], []];
  const exact =
    catalog.byName.get(q) ?? custom.find((entry) => entry.name === q);
  const pool: readonly PickerEmoji[] = [...catalog.all, ...custom];
  for (const entry of pool) {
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

/** Composer `:` suggestions: the hand-picked list's ranking first, then the
 *  full set, up to `limit`. */
export function composerEmojiMatches(
  catalog: EmojiCatalog | null,
  curated: readonly EmojiEntry[],
  query: string,
  limit: number,
): EmojiEntry[] {
  const out = [...curated];
  const seen = new Set(out.map((entry) => entry.char));
  if (catalog)
    for (const entry of searchCatalog(catalog, query)) {
      if (out.length >= limit) break;
      if (seen.has(entry.char)) continue;
      seen.add(entry.char);
      out.push(entry);
    }
  return out.slice(0, limit);
}
