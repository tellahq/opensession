// The ids the new layout's minibar can carry besides Sessions. Kept apart
// from the pref (lib/minibar-pref.ts) so a test can read them without the
// pref's server sync.

/** Everything the minibar can carry besides Sessions, in the order it shows
 *  them: the places first, then single pages pinned beside them. */
export const MINIBAR_ITEM_IDS = [
  "channels",
  "team",
  "support",
  "library",
  "prs",
  "issues",
  "tasks",
  "catchup",
  "automations",
  "goals",
  "security",
  "reports",
  "databases",
  "analytics",
  "chartmogul",
  "mcpanalytics",
  "meetings",
  "roadmap",
] as const;

export type MinibarItemId = (typeof MINIBAR_ITEM_IDS)[number];

/** Single sidebar starts with just three shortcuts above Sessions. */
export const DEFAULT_SIDEBAR_SHORTCUTS: readonly MinibarItemId[] = [
  "channels",
  "support",
  "library",
];

/** Every place besides Sessions, and no single page. */
export const DEFAULT_MINIBAR_ITEMS: readonly MinibarItemId[] = [
  "channels",
  "team",
  "support",
  "library",
];

/**
 * Places added after people began choosing what their minibar shows. A stored
 * choice lists what is shown, so it says nothing about a place that did not
 * exist yet: these join the bar unless the choice names them as hidden
 * (`!team`), which is how leaving one out is stored.
 */
export const LATE_MINIBAR_ITEMS: readonly MinibarItemId[] = ["team"];

const KNOWN: ReadonlySet<string> = new Set(MINIBAR_ITEM_IDS);

// Stored as the ids joined by commas, in catalog order. The pref's value is
// that string rather than an array, so a read returns the same snapshot
// until something changes (useSyncExternalStore compares by identity).
export function normalizeMinibarItems(ids: Iterable<string>): string {
  const shown = new Set(ids);
  return MINIBAR_ITEM_IDS.filter((id) => shown.has(id)).join(",");
}

/** A stored choice as the shown ids. A late place the choice does not name
 *  either way is shown (LATE_MINIBAR_ITEMS). */
export function decodeMinibarItems(raw: string): string {
  const stored = raw.split(",");
  const late = LATE_MINIBAR_ITEMS.filter(
    (id) => !stored.includes(id) && !stored.includes(`!${id}`),
  );
  return normalizeMinibarItems([
    ...stored.filter((id) => KNOWN.has(id)),
    ...late,
  ]);
}

/** The shown ids as a stored choice, naming each late place left out so it
 *  stays out. Only Sessions in the bar is a real choice too: it is stored as
 *  a marker rather than an empty string, which reads as no choice at all and
 *  would put the defaults back on the next device. */
export function encodeMinibarItems(value: string): string {
  const shown = new Set(value.split(","));
  const hiddenLate = LATE_MINIBAR_ITEMS.filter((id) => !shown.has(id)).map(
    (id) => `!${id}`,
  );
  return [value, ...hiddenLate].filter(Boolean).join(",") || "-";
}
