/**
 * A channel's details panel: topic, description and members, read with the
 * caller's grant. Member ids come from conversations.members (a few pages at
 * most) and are named from the workspace roster the composer already caches,
 * so opening the panel costs one info call and a members page or two. Cached
 * per caller and channel for a couple of minutes.
 */
import {
  sortMembers,
  type ChannelDetails,
  type ChannelMember,
} from "../../shared/slack-channel-details";
import { slackApiGet } from "./slack-api";

const TTL_MS = 2 * 60 * 1000;
/** conversations.members pages at 1000; the panel lists up to this many. */
const MAX_MEMBERS = 1000;

const g = globalThis as {
  __slackChannelDetails?: Map<
    string,
    { at: number; value: Promise<ChannelDetails> }
  >;
};
const cache = (g.__slackChannelDetails ??= new Map());

async function loadDetails(
  channelId: string,
  token: string,
  self: string | undefined,
): Promise<ChannelDetails> {
  const info = await slackApiGet(
    "conversations.info",
    { channel: channelId, include_num_members: true },
    token,
  );
  if (!info?.ok) throw new Error(info?.error || "conversations.info failed");
  const ids: string[] = [];
  let cursor = "";
  let truncated = false;
  do {
    const page = await slackApiGet(
      "conversations.members",
      { channel: channelId, limit: 1000, cursor: cursor || undefined },
      token,
    );
    if (!page?.ok) break;
    ids.push(
      ...(page.members || []).filter((id: unknown) => typeof id === "string"),
    );
    cursor = page.response_metadata?.next_cursor || "";
    if (ids.length >= MAX_MEMBERS) {
      truncated = !!cursor;
      break;
    }
  } while (cursor);
  const { slackMentionUsers } = await import("./user-directory");
  const roster = new Map(
    (await slackMentionUsers().catch(() => [])).map((user) => [user.id, user]),
  );
  const members: ChannelMember[] = [];
  for (const id of ids.slice(0, MAX_MEMBERS)) {
    const user = roster.get(id);
    // Deactivated people and apps are not in the roster; Slack's own list
    // leaves them out too.
    if (!user) continue;
    const member: ChannelMember = { id, name: user.realName || user.name };
    if (user.image) member.image = user.image;
    members.push(member);
  }
  const channel = info.channel || {};
  const details: ChannelDetails = {
    topic: String(channel.topic?.value || ""),
    purpose: String(channel.purpose?.value || ""),
    members: sortMembers(members, self),
    memberCount:
      typeof channel.num_members === "number"
        ? channel.num_members
        : ids.length,
    truncated,
  };
  if (typeof channel.created === "number") details.created = channel.created;
  return details;
}

export function slackChannelDetails(
  caller: string,
  token: string,
  channelId: string,
  self?: string,
): Promise<ChannelDetails> {
  const key = `${caller}:${channelId}`;
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < TTL_MS) return hit.value;
  const value = loadDetails(channelId, token, self);
  const entry = { at: Date.now(), value };
  cache.set(key, entry);
  value.catch(() => {
    if (cache.get(key) === entry) cache.delete(key);
  });
  return value;
}

/** The topic or description changed: read it again next time. */
export function forgetChannelDetails(caller: string, channelId: string): void {
  cache.delete(`${caller}:${channelId}`);
}
