import type { DocsHistoryEntry } from "../../shared/docs/types";

/**
 * A version picked in a page's history, with the page it was picked for:
 * `page` is the newest version in the list the pick was made from. The two
 * are kept together. The list is loaded again while the dialog is open, and
 * by then the path may hold another page (a push replaced it): a restore
 * that named the page from the newer list would write this page's old text
 * into that one.
 */
export interface VersionPick {
  sha: string;
  page: string;
}

/** Pick `sha` from `entries` (newest first). */
export function pickVersion(
  entries: readonly DocsHistoryEntry[],
  sha: string,
): VersionPick | null {
  const page = entries[0]?.sha;
  return page ? { sha, page } : null;
}

/** The version shown: the one picked, or the newest until one is. */
export function shownVersion(
  picked: VersionPick | null,
  entries: readonly DocsHistoryEntry[],
): VersionPick | null {
  return picked ?? pickVersion(entries, entries[0]?.sha ?? "");
}
