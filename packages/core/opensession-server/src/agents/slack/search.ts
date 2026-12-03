/**
 * Search in the Channels place: Slack's search.messages with the person's
 * own grant, so results are what they may read. search.messages is a tier 2
 * method (about 20 calls a minute), so answers are cached per person and
 * query for a minute and identical requests share one call.
 */
import { slackApiGet } from "./slack-api";
import { searchedMessage, type SearchedMessage } from "./my-threads";
import { messageFiles, type SlackMessageFile } from "./message-view";
import { resolveSlackUser } from "./slack-api";

const TTL_MS = 60 * 1000;
const MAX_ENTRIES = 100;
export const SEARCH_PAGE_SIZE = 20;

export type SearchSort = "score" | "timestamp";

export interface SearchPage {
  matches: Array<{ found: SearchedMessage; raw: unknown }>;
  total: number;
  page: number;
  pages: number;
}

const cache = new Map<string, { at: number; value: Promise<SearchPage> }>();

/** One page of matches for `query`, best or newest first. */
export function searchSlack(
  caller: string,
  token: string,
  query: string,
  opts: { page?: number; sort?: SearchSort } = {},
): Promise<SearchPage> {
  const page = Math.max(1, Math.min(opts.page ?? 1, 100));
  const sort = opts.sort ?? "score";
  const key = `${caller}\n${sort}\n${page}\n${query}`;
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < TTL_MS) return hit.value;
  const value = slackApiGet(
    "search.messages",
    { query, sort, sort_dir: "desc", count: SEARCH_PAGE_SIZE, page },
    token,
  ).then((data): SearchPage => {
    if (!data?.ok) throw new Error(data?.error || "search failed");
    const matches: SearchPage["matches"] = [];
    for (const raw of data.messages?.matches || []) {
      const found = searchedMessage(raw);
      if (found) matches.push({ found, raw });
    }
    const paging = data.messages?.paging || {};
    return {
      matches,
      total: Number(paging.total) || matches.length,
      page: Number(paging.page) || page,
      pages: Number(paging.pages) || 1,
    };
  });
  // A failure is not cached: the next try asks Slack again.
  value.catch(() => cache.delete(key));
  cache.set(key, { at: Date.now(), value });
  for (const old of cache.keys()) {
    if (cache.size <= MAX_ENTRIES) break;
    cache.delete(old);
  }
  return value;
}

/** A file search.files found, as the Search page's Files tab lists it. */
export interface FoundFile {
  file: SlackMessageFile;
  /** Who shared it, by name. */
  userName?: string;
  /** When it was shared, Unix seconds. */
  at: number;
}

export interface FileSearchPage {
  files: FoundFile[];
  total: number;
  page: number;
  pages: number;
}

const fileCache = new Map<
  string,
  { at: number; value: Promise<FileSearchPage> }
>();

/** One page of files matching `query` (search.files, also tier 2), cached
 *  per person and query for a minute like message search. */
export function searchSlackFiles(
  caller: string,
  token: string,
  query: string,
  opts: { page?: number; sort?: SearchSort } = {},
): Promise<FileSearchPage> {
  const page = Math.max(1, Math.min(opts.page ?? 1, 100));
  const sort = opts.sort ?? "score";
  const key = `${caller}\n${sort}\n${page}\n${query}`;
  const hit = fileCache.get(key);
  if (hit && Date.now() - hit.at < TTL_MS) return hit.value;
  const value = slackApiGet(
    "search.files",
    { query, sort, sort_dir: "desc", count: SEARCH_PAGE_SIZE, page },
    token,
  ).then(async (data): Promise<FileSearchPage> => {
    if (!data?.ok) throw new Error(data?.error || "search failed");
    const raw: any[] = Array.isArray(data.files?.matches)
      ? data.files.matches
      : [];
    const files = await Promise.all(
      raw.map(async (match): Promise<FoundFile | null> => {
        const file = messageFiles([match])[0];
        if (!file) return null;
        const user =
          typeof match.user === "string"
            ? await resolveSlackUser(match.user).catch(() => null)
            : null;
        const userName = user?.name || match.username || undefined;
        return {
          file,
          ...(userName ? { userName: String(userName) } : {}),
          at: Number(match.timestamp || match.created) || 0,
        };
      }),
    );
    const paging = data.files?.paging || {};
    const found = files.filter((f): f is FoundFile => !!f);
    return {
      files: found,
      total: Number(paging.total) || found.length,
      page: Number(paging.page) || page,
      pages: Number(paging.pages) || 1,
    };
  });
  value.catch(() => fileCache.delete(key));
  fileCache.set(key, { at: Date.now(), value });
  for (const old of fileCache.keys()) {
    if (fileCache.size <= MAX_ENTRIES) break;
    fileCache.delete(old);
  }
  return value;
}
