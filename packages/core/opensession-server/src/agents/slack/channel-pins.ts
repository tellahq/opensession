/**
 * A channel's bookmarks and pinned messages, read with the caller's grant
 * (bookmarks:read, pins:read). A grant from before those scopes says so
 * instead of failing, so the panel can ask for a reconnect. Cached per
 * caller and channel for a minute.
 */
import {
  bookmarkView,
  pinnedMessages,
  type ChannelBookmark,
} from "../../shared/slack-pins";
import { slackApiGet } from "./slack-api";

const TTL_MS = 60 * 1000;

export interface ChannelPins {
  bookmarks: ChannelBookmark[];
  pins: unknown[];
  /** The grant lacks a scope this needs: reconnect to see it all. */
  reconnect: boolean;
}

const g = globalThis as {
  __slackChannelPins?: Map<string, { at: number; value: Promise<ChannelPins> }>;
};
const cache = (g.__slackChannelPins ??= new Map());

async function loadPins(
  caller: string,
  token: string,
  channelId: string,
): Promise<ChannelPins> {
  const [marks, pinned] = await Promise.all([
    slackApiGet("bookmarks.list", { channel_id: channelId }, token).catch(
      () => null,
    ),
    slackApiGet("pins.list", { channel: channelId }, token).catch(() => null),
  ]);
  const reconnect =
    marks?.error === "missing_scope" || pinned?.error === "missing_scope";
  const bookmarks: ChannelBookmark[] = [];
  for (const raw of marks?.ok ? marks.bookmarks || [] : []) {
    const view = bookmarkView(raw);
    if (view) bookmarks.push(view);
  }
  const pins: unknown[] = [];
  if (pinned?.ok) {
    const { messageConverter } = await import("./message-view");
    const convert = await messageConverter(caller, token);
    for (const raw of pinnedMessages(pinned.items).slice(0, 50)) {
      const message = await convert(raw, { inThread: true }).catch(() => null);
      if (message) pins.push(message);
    }
  }
  return { bookmarks, pins, reconnect };
}

/** A pin changed: read the list again next time. */
export function forgetChannelPins(caller: string, channelId: string): void {
  cache.delete(`${caller}:${channelId}`);
}

export function slackChannelPins(
  caller: string,
  token: string,
  channelId: string,
): Promise<ChannelPins> {
  const key = `${caller}:${channelId}`;
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < TTL_MS) return hit.value;
  const value = loadPins(caller, token, channelId);
  const entry = { at: Date.now(), value };
  cache.set(key, entry);
  value.catch(() => {
    if (cache.get(key) === entry) cache.delete(key);
  });
  return value;
}
