/**
 * Browse channels in the Channels place: every public channel in the
 * workspace with its purpose, size and whether the person is in it, read
 * with their own grant. conversations.list is a tier 2 method, so the list is
 * cached per person for a few minutes and concurrent asks share one walk.
 */
import type { BrowseChannel } from "../../shared/slack-browse";
import { slackApiGet } from "./slack-api";

const TTL_MS = 5 * 60 * 1000;
/** Ten pages of 1000 covers any realistic workspace without an unbounded walk. */
const MAX_PAGES = 10;

interface Entry {
  token: string;
  at: number;
  value: Promise<BrowseChannel[]>;
}

const g = globalThis as { __slackBrowseChannels?: Map<string, Entry> };
const cache: Map<string, Entry> = (g.__slackBrowseChannels ??= new Map());

async function listPublicChannels(token: string): Promise<BrowseChannel[]> {
  const out: BrowseChannel[] = [];
  let cursor = "";
  for (let page = 0; page < MAX_PAGES; page += 1) {
    const data = await slackApiGet(
      "conversations.list",
      {
        types: "public_channel",
        exclude_archived: true,
        limit: 1000,
        cursor: cursor || undefined,
      },
      token,
    );
    if (!data?.ok) {
      if (page === 0)
        throw new Error(data?.error || "conversations.list failed");
      break;
    }
    for (const channel of data.channels || []) {
      if (typeof channel?.id !== "string" || typeof channel?.name !== "string")
        continue;
      out.push({
        id: channel.id,
        name: channel.name,
        purpose: String(channel.purpose?.value || channel.topic?.value || ""),
        memberCount:
          typeof channel.num_members === "number" ? channel.num_members : 0,
        member: channel.is_member === true,
      });
    }
    cursor = data.response_metadata?.next_cursor || "";
    if (!cursor) break;
  }
  return out;
}

/** Every public channel `caller` can see, cached for a few minutes. */
export function browseChannels(
  caller: string,
  token: string,
): Promise<BrowseChannel[]> {
  const hit = cache.get(caller);
  if (hit && hit.token === token && Date.now() - hit.at < TTL_MS)
    return hit.value;
  const value = listPublicChannels(token);
  const entry = { token, at: Date.now(), value };
  cache.set(caller, entry);
  value.catch(() => {
    if (cache.get(caller) === entry) cache.delete(caller);
  });
  return value;
}

/** The person joined or left `channelId`: show it without a refetch. */
export function markBrowseMembership(
  caller: string,
  channelId: string,
  member: boolean,
): void {
  const hit = cache.get(caller);
  if (!hit) return;
  hit.value = hit.value.then((channels) =>
    channels.map((channel) =>
      channel.id === channelId
        ? {
            ...channel,
            member,
            memberCount: Math.max(0, channel.memberCount + (member ? 1 : -1)),
          }
        : channel,
    ),
  );
}
