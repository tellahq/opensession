/**
 * Slack's huddle AI notes, kept as meeting notes beside Open Session's own.
 *
 * Slack posts each finished huddle as a `huddle_thread` message whose room
 * names the AI notes canvas (shared/slack-huddle-canvas.ts reads it). A
 * channel's notes are found in its history; the Meetings page finds recent
 * ones across channels with Slack's file search. Both read with the person's
 * own grant, so only what they can see in Slack is fetched, and each canvas
 * is downloaded once and again only after it changes.
 *
 * A note keeps the channel as its origin, so a private channel's notes stay
 * behind the same check as Open Session's own (routes/meeting-notes.ts).
 */

import { readHuddleCanvas } from "../shared/slack-huddle-canvas";
import type { MeetingNote } from "../shared/meeting-notes";
import { getMeetingNote, saveMeetingNote } from "./meeting-notes";

/** How often one channel's history, or one person's search, is read again. */
const SYNC_EVERY_MS = 2 * 60_000;
/** History pages read per channel sync (200 messages each). */
const HISTORY_PAGES = 3;
const SEARCH_COUNT = 40;
const CANVAS_MAX_BYTES = 2 * 1024 * 1024;

/** The part of a Slack file object a huddle canvas needs. */
interface CanvasFile {
  id: string;
  is_huddle_canvas?: boolean;
  filetype?: string;
  title?: string;
  huddle_date_start?: number;
  huddle_date_end?: number;
  created?: number;
  updated?: number;
  url_private_download?: string;
  permalink?: string;
  channels?: string[];
  groups?: string[];
  ims?: string[];
}

/** Slack's AI notes canvas for a huddle. Search results may leave out the
 *  huddle fields, so the canvas title also counts. */
function isHuddleCanvas(file: CanvasFile | undefined): file is CanvasFile {
  if (!file) return false;
  if (file.is_huddle_canvas) return true;
  return file.filetype === "quip" && /huddle ai notes/i.test(file.title || "");
}

export function slackNoteId(fileId: string): string {
  return `slack-${fileId}`;
}

const lastSync = new Map<string, number>();
const inFlight = new Map<string, Promise<void>>();

/** Run `sync` at most once per SYNC_EVERY_MS for `key`, sharing a run in
 *  flight. A failure is logged and retried on the next request. */
function throttled(key: string, sync: () => Promise<void>): Promise<void> {
  const running = inFlight.get(key);
  if (running) return running;
  if (Date.now() - (lastSync.get(key) ?? 0) < SYNC_EVERY_MS)
    return Promise.resolve();
  const run = sync()
    .then(() => void lastSync.set(key, Date.now()))
    .catch((error) =>
      console.warn(
        `[meeting-notes] Slack sync ${key} failed:`,
        error instanceof Error ? error.message : String(error),
      ),
    )
    .finally(() => inFlight.delete(key));
  inFlight.set(key, run);
  if (lastSync.size > 2_000) lastSync.clear();
  return run;
}

/** Keep this channel's Slack huddle notes, newest history first. */
export function syncChannelHuddleNotes(
  channelId: string,
  token: string,
  caller: string,
): Promise<void> {
  return throttled(`channel:${caller}:${channelId}`, async () => {
    const { slackApiGet } = await import("../agents/slack/slack-api");
    let cursor: string | undefined;
    for (let page = 0; page < HISTORY_PAGES; page++) {
      const data = await slackApiGet(
        "conversations.history",
        { channel: channelId, limit: 200, cursor },
        token,
      );
      if (!data?.ok) throw new Error(data?.error || "history failed");
      for (const message of data.messages || []) {
        if (message?.subtype !== "huddle_thread") continue;
        for (const file of message.files || [])
          if (isHuddleCanvas(file)) await importCanvas(file, channelId, token);
      }
      cursor = data.response_metadata?.next_cursor || undefined;
      if (!cursor) break;
    }
  });
}

/** Keep the caller's recent Slack huddle notes from every channel they can
 *  read, through Slack's file search. */
export function syncRecentHuddleNotes(
  token: string,
  caller: string,
): Promise<void> {
  return throttled(`search:${caller}`, async () => {
    const { slackApiGet } = await import("../agents/slack/slack-api");
    const data = await slackApiGet(
      "search.files",
      {
        query: "Huddle AI notes",
        sort: "timestamp",
        sort_dir: "desc",
        count: SEARCH_COUNT,
      },
      token,
    );
    if (!data?.ok) throw new Error(data?.error || "search failed");
    for (const file of data.files?.matches || []) {
      if (!isHuddleCanvas(file)) continue;
      const channelId = [
        ...(file.channels || []),
        ...(file.groups || []),
        ...(file.ims || []),
      ][0];
      if (channelId) await importCanvas(file, channelId, token);
    }
  });
}

/** Save one canvas as a note, unless the saved copy is already current. */
async function importCanvas(
  file: CanvasFile,
  channelId: string,
  token: string,
): Promise<void> {
  if (!file.id || !file.url_private_download) return;
  const updated = (file.updated || file.created || 0) * 1000;
  const id = slackNoteId(file.id);
  const saved = await getMeetingNote(id);
  // Notes saved before pictures were kept are read once more for them.
  if (saved?.source && saved.source.updated >= updated && saved.avatars) return;
  const html = await downloadCanvas(file.url_private_download, token);
  if (!html) return;
  const { resolveSlackUser } = await import("../agents/slack/slack-api");
  const place = await placeName(channelId, token);
  // Mentions read as names: people from the cached roster, this channel by
  // the name it has now. Another channel keeps its id.
  const names = new Map<string, string>();
  const pictures = new Map<string, string>();
  for (const ref of html.match(/@U[A-Z0-9]+/g) ?? []) {
    if (names.has(ref)) continue;
    const user = await resolveSlackUser(ref.slice(1)).catch(() => null);
    const name = user?.name || ref.slice(1);
    // By name, not as an @-mention: the notes are read, not sent.
    names.set(ref, name);
    if (user?.avatarUrl) pictures.set(name, user.avatarUrl);
  }
  names.set(`#${channelId}`, place);
  const read = readHuddleCanvas(html, (ref) => names.get(ref) ?? ref);
  const startedAt = (file.huddle_date_start || file.created || 0) * 1000;
  const endedAt = (file.huddle_date_end || 0) * 1000 || startedAt;
  const attendees = read.attendees.map((user) => names.get(`@${user}`) ?? user);
  const avatars: Record<string, string> = {};
  for (const name of attendees) {
    const picture = pictures.get(name);
    if (picture) avatars[name] = picture;
  }
  const note: MeetingNote = {
    id,
    origin: `channel:${channelId}`,
    sessionId: null,
    title:
      read.topic ||
      (place.startsWith("#") ? `Huddle in ${place}` : `Huddle with ${place}`),
    place,
    startedAt,
    endedAt,
    attendees,
    gist: read.gist,
    avatars,
    summary: read.summary,
    transcript: [],
    source: {
      kind: "slack",
      url: file.permalink || "",
      updated,
    },
  };
  await saveMeetingNote(note);
}

async function downloadCanvas(
  url: string,
  token: string,
): Promise<string | null> {
  // Only Slack's own file host, as /api/slack/file allows.
  if (!/^https:\/\/files\.slack\.com\//.test(url)) return null;
  const res = await fetch(url, {
    headers: { Authorization: `Bearer ${token}` },
    redirect: "manual",
    signal: AbortSignal.timeout(15_000),
  }).catch(() => null);
  // Slack answers a token without access with its login page.
  if (!res?.ok || !(res.headers.get("content-type") || "").includes("html")) {
    await res?.body?.cancel().catch(() => {});
    return null;
  }
  const html = await res.text();
  return html.length > CANVAS_MAX_BYTES ? null : html;
}

const places = new Map<string, { name: string; at: number }>();

/** `#name` for a channel, the person or people for a direct message. */
async function placeName(channelId: string, token: string): Promise<string> {
  const known = places.get(channelId);
  if (known && Date.now() - known.at < 10 * 60_000) return known.name;
  const [{ slackApiGet, resolveSlackUser }, { conversationKind }] =
    await Promise.all([
      import("../agents/slack/slack-api"),
      import("../agents/slack/conversations"),
    ]);
  const info = await slackApiGet(
    "conversations.info",
    { channel: channelId },
    token,
  ).catch(() => null);
  const channel = info?.ok ? info.channel || {} : {};
  const kind = info?.ok ? conversationKind(channel) : "channel";
  const name =
    kind === "dm" && typeof channel.user === "string"
      ? (await resolveSlackUser(channel.user).catch(() => null))?.name ||
        "Direct message"
      : kind === "group"
        ? "Group message"
        : `#${channel.name || channelId}`;
  if (places.size > 2_000) places.clear();
  places.set(channelId, { name, at: Date.now() });
  return name;
}
