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

/** Slack's date filter, as the Search page offers it. */
export type SearchDate = "any" | "today" | "yesterday" | "week" | "month";

export const SEARCH_DATES: readonly { id: SearchDate; label: string }[] = [
  { id: "any", label: "Any time" },
  { id: "today", label: "Today" },
  { id: "yesterday", label: "Yesterday" },
  { id: "week", label: "Last 7 days" },
  { id: "month", label: "Last 30 days" },
];

const DATE_TOKEN = /^(on|after|before|during):/i;

function isoDay(now: Date, daysBack: number): string {
  const day = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  day.setDate(day.getDate() - daysBack);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${day.getFullYear()}-${pad(day.getMonth() + 1)}-${pad(day.getDate())}`;
}

/** The modifier Slack takes for a date choice. `after:` is exclusive, so
 *  the last 7 days start after the 8th day back. */
function dateToken(date: SearchDate, now: Date): string {
  if (date === "today") return `on:${isoDay(now, 0)}`;
  if (date === "yesterday") return `on:${isoDay(now, 1)}`;
  if (date === "week") return `after:${isoDay(now, 8)}`;
  if (date === "month") return `after:${isoDay(now, 31)}`;
  return "";
}

function tokens(query: string): string[] {
  return query.trim().split(/\s+/).filter(Boolean);
}

/** Which date choice a query carries, or "custom" for a date modifier typed
 *  by hand. */
export function searchDateOf(
  query: string,
  now = new Date(),
): SearchDate | "custom" {
  const dates = tokens(query).filter((t) => DATE_TOKEN.test(t));
  if (!dates.length) return "any";
  if (dates.length > 1) return "custom";
  const found = SEARCH_DATES.find(
    ({ id }) => dateToken(id, now) === dates[0]!.toLowerCase(),
  );
  return found?.id ?? "custom";
}

/** The query with its date modifiers swapped for this choice. */
export function withSearchDate(
  query: string,
  date: SearchDate,
  now = new Date(),
): string {
  const rest = tokens(query).filter((t) => !DATE_TOKEN.test(t));
  const token = dateToken(date, now);
  return (token ? [...rest, token] : rest).join(" ");
}

/** Whether the query has this modifier, in any case. */
export function hasSearchToken(query: string, token: string): boolean {
  const key = token.toLowerCase();
  return tokens(query).some((t) => t.toLowerCase() === key);
}

/** The query with this modifier added, or taken out when it is there. */
export function toggleSearchToken(query: string, token: string): string {
  const key = token.toLowerCase();
  const all = tokens(query);
  const rest = all.filter((t) => t.toLowerCase() !== key);
  return (rest.length === all.length ? [...rest, token] : rest).join(" ");
}

const FROM_PERSON = /^from:<@([UW][A-Z0-9]+)>$/i;

/** The person a query keeps to with Slack's `from:<@id>`, if any. */
export function searchFromOf(query: string): string | undefined {
  for (const t of tokens(query)) {
    const id = FROM_PERSON.exec(t)?.[1];
    if (id) return id.toUpperCase();
  }
  return undefined;
}

/** The query kept to this person's messages, or to anyone's (null). */
export function withSearchFrom(query: string, userId: string | null): string {
  const rest = tokens(query).filter((t) => !FROM_PERSON.test(t));
  return (userId ? [...rest, `from:<@${userId}>`] : rest).join(" ");
}

const IN_TOKEN = /^in:/i;
const IN_CHANNEL = /^in:<#([CG][A-Z0-9]+)(?:\|[^>]*)?>$/i;
const IN_NAME = /^in:#(\S+)$/i;
/** A direct message, by the other person: Slack's `in:<@id>`. */
const IN_PERSON = /^in:<@([UW][A-Z0-9]+)(?:\|[^>]*)?>$/i;

/** The conversation a query keeps to: a channel by Slack's `in:<#id>` or
 *  `in:#name`, a direct message by `in:<@person>`. */
export function searchInOf(
  query: string,
): { id: string } | { name: string } | { person: string } | undefined {
  for (const t of tokens(query)) {
    const id = IN_CHANNEL.exec(t)?.[1];
    if (id) return { id: id.toUpperCase() };
    const person = IN_PERSON.exec(t)?.[1];
    if (person) return { person: person.toUpperCase() };
    const name = IN_NAME.exec(t)?.[1];
    if (name) return { name: name.toLowerCase() };
  }
  return undefined;
}

/** The query kept to one channel (its id) or one person's direct message
 *  (their user id), or to every conversation (null). */
export function withSearchIn(query: string, id: string | null): string {
  const rest = tokens(query).filter((t) => !IN_TOKEN.test(t));
  if (!id) return rest.join(" ");
  const token = /^[UW]/i.test(id) ? `in:<@${id}>` : `in:<#${id}>`;
  return [...rest, token].join(" ");
}

/** A query as the Search field shows it: the words, with the person and
 *  channel filters (Slack ids no one reads) left to their chips. */
export interface SearchFieldParts {
  text: string;
  filters: string[];
}

export function splitSearchQuery(query: string): SearchFieldParts {
  const text: string[] = [];
  const filters: string[] = [];
  for (const t of tokens(query))
    (FROM_PERSON.test(t) || IN_CHANNEL.test(t) || IN_PERSON.test(t)
      ? filters
      : text
    ).push(t);
  return { text: text.join(" "), filters };
}

/** What the field holds, joined back to the chips' filters. */
export function joinSearchQuery(text: string, filters: readonly string[]) {
  return [...tokens(text), ...filters].join(" ");
}

/** A conversation the In filter names: a channel by its name, or a group
 *  message by its people. */
export type SearchPlaceName = { channel: string } | { people: string };

/** A past search as the Recent list reads it: its words, then the person
 *  and conversation filters by name ("launch in #design from Ada", "plan
 *  with Ada", "plan with Ada, Grace" for a group message). An id with no
 *  name yet reads as "someone" or "a channel". */
export function searchLabel(
  query: string,
  channelName: (id: string) => SearchPlaceName | undefined,
  personName: (id: string) => string | undefined,
): string {
  const parts = splitSearchQuery(query);
  const words = parts.text ? [parts.text] : [];
  for (const filter of parts.filters) {
    const person = FROM_PERSON.exec(filter)?.[1];
    if (person) {
      words.push(`from ${personName(person.toUpperCase()) ?? "someone"}`);
      continue;
    }
    const dm = IN_PERSON.exec(filter)?.[1];
    if (dm) {
      words.push(`with ${personName(dm.toUpperCase()) ?? "someone"}`);
      continue;
    }
    const channel = IN_CHANNEL.exec(filter)?.[1];
    if (channel) {
      const name = channelName(channel.toUpperCase());
      words.push(
        name === undefined
          ? "in a channel"
          : "channel" in name
            ? `in #${name.channel}`
            : `with ${name.people}`,
      );
    }
  }
  return words.join(" ");
}

/** The one-tap filters' modifiers, as the Search page toggles them. */
const TOGGLE_TOKENS = new Set(["from:me", "has:link", "is:thread"]);

function isFilterToken(t: string): boolean {
  return (
    DATE_TOKEN.test(t) ||
    FROM_PERSON.test(t) ||
    IN_TOKEN.test(t) ||
    TOGGLE_TOKENS.has(t.toLowerCase())
  );
}

/** Whether any of the Search page's filters is on. */
export function hasSearchFilters(query: string): boolean {
  return tokens(query).some(isFilterToken);
}

/** The query with every filter taken off, the words kept. */
export function withoutSearchFilters(query: string): string {
  return tokens(query)
    .filter((t) => !isFilterToken(t))
    .join(" ");
}
