// Search results as the Search page lists them: grouped by conversation,
// the groups in the order their best match came.

import type { SearchResult } from "./api/slack-channels";

export interface SearchGroup {
  channelId: string;
  results: SearchResult[];
}

export function groupSearchResults(
  results: readonly SearchResult[],
): SearchGroup[] {
  const groups = new Map<string, SearchGroup>();
  for (const result of results) {
    const group = groups.get(result.channelId);
    if (group) group.results.push(result);
    else
      groups.set(result.channelId, {
        channelId: result.channelId,
        results: [result],
      });
  }
  return [...groups.values()];
}

/** Recent searches, newest first: this one added, a repeat moved to the
 *  front (whatever its case), at most `max`. */
export function withRecentSearch(
  recent: readonly string[],
  query: string,
  max = 8,
): string[] {
  const q = query.trim();
  if (!q) return [...recent];
  const key = q.toLowerCase();
  return [q, ...recent.filter((r) => r.toLowerCase() !== key)].slice(0, max);
}
