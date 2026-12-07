import { z } from "zod";
import type { BrowseChannel } from "../../../shared/slack-browse";
import type {
  CreateChannelBody,
  ForwardBody,
} from "../../../shared/slack-share";
import type { ScheduledMessage } from "../../../shared/slack-scheduled";
import type {
  ChannelDetails,
  ChannelTextBody,
} from "../../../shared/slack-channel-details";
import type {
  SlackPerson,
  SlackPersonStatus,
} from "../../../shared/slack-person";
import type { RichAttachment, RichBlock } from "../../../shared/slack-rich";
import type { RichTextBlock } from "../../../shared/slack-richtext";
import type { ChannelBookmark } from "../../../shared/slack-pins";
import type { SlackSelf, StatusBody } from "../../../shared/slack-status";
import type { EmojiCatalogPayload } from "../../../shared/slack-emoji";
import { BASE_PATH } from "../base";
import { BASE, request } from "./request";

// The Channels place's Slack calls (server/routes/slack-channels.ts). Reads
// and posts go through the signed-in person's own Slack grant.

export type ConversationKind = "channel" | "private" | "dm" | "group";

/** One of the other people in a group message. */
export interface ConversationMember {
  name: string;
  avatarUrl?: string;
}

export interface Conversation {
  id: string;
  name: string;
  kind: ConversationKind;
  userId?: string;
  avatarUrl?: string;
  /** A group message: the other people, by name and picture. */
  members?: ConversationMember[];
  unread?: boolean;
  unreadCount?: number;
  latestTs?: string;
}

export interface ConversationsPayload {
  /** The person has connected their Slack account. */
  connected: boolean;
  conversations: Conversation[];
  /** False for a grant from before direct messages were asked for. */
  directMessages: boolean;
}

export interface ConversationInfo {
  id: string;
  name: string;
  kind: ConversationKind;
  avatarUrl?: string;
  members?: ConversationMember[];
  topic: string;
  memberCount?: number;
  /** A channel: whether the person is in it. */
  isMember?: boolean;
}

export interface MessageReaction {
  name: string;
  count: number;
  /** Unicode char for standard emoji. */
  emoji?: string;
  /** Image URL for custom workspace emoji. */
  url?: string;
  /** The person reacted with this one. */
  mine?: boolean;
  /** Everyone else who reacted, by name, as far as Slack lists them. */
  people?: string[];
}

export interface MessageFile {
  name: string;
  /** Root-relative API path of an image's preview, or a video's poster. */
  thumb?: string;
  /** Root-relative API path of an audio clip or voice memo. */
  audio?: string;
  /** A voice memo's loudness over time, 0 to 100. */
  waveform?: number[];
  /** Root-relative API path of a PDF's or document's first page. */
  preview?: string;
  /** Root-relative API path that saves the file. */
  download?: string;
  /** Slack's name for the kind of file: "PDF", "Zip". */
  kind?: string;
  /** In bytes. */
  size?: number;
  /** Root-relative API path of an image at full size, for the lightbox. */
  full?: string;
  /** Root-relative API path of a video, streamed. */
  video?: string;
  /** A video's length, in ms. */
  durationMs?: number;
  width?: number;
  height?: number;
  permalink?: string;
}

export interface ChannelMessage {
  ts: string;
  userId?: string;
  userName: string;
  avatarUrl?: string;
  text: string;
  isBot: boolean;
  replyCount?: number;
  latestReply?: string;
  replyUsers?: { name: string; avatarUrl?: string }[];
  reactions?: MessageReaction[];
  files?: MessageFile[];
  edited?: boolean;
  /** Pinned to the conversation. */
  pinned?: boolean;
  /** A thread reply also sent to the channel. */
  broadcast?: boolean;
  /** Slack's "joined the channel" line, shown dim. */
  joined?: boolean;
  /** A rename, topic, description or archive, as the line after the
   *  name ("renamed the channel from #a to #b"). */
  event?: string;
  /** Who else joined right after, folded into this one line. */
  joinedOthers?: string[];
  /** A Slack huddle: when it ran and who joined (the first few by name). */
  huddle?: {
    startedAt: number;
    /** Absent while it is still going. */
    endedAt?: number;
    count: number;
    people: { name: string; avatarUrl?: string }[];
  };
  /** An app's own layout, shown in place of the text. */
  blocks?: RichBlock[];
  /** App cards, link previews and shared messages under the text. */
  attachments?: RichAttachment[];
  /** A person's formatting, drawn as Slack draws it; `text` stays for
   *  copying and search. */
  rich?: RichTextBlock[];
  /** The reader wrote it, so they may edit or delete it. */
  mine?: boolean;
  /** For an own message: its Slack markup, to edit from. */
  source?: string;
  /** Sent from here and not yet in Slack: shown dimmed, no actions. */
  pending?: boolean;
}

export interface MessagesPage {
  messages: ChannelMessage[];
  hasMore: boolean;
  /** Read with the person's own grant (they can post). */
  asUser: boolean;
  /** Asked for with `read`: where the person had read to. */
  lastRead?: string;
}

const channelPath = (id: string) => `/slack/channels/${encodeURIComponent(id)}`;

export function fetchConversations(): Promise<ConversationsPayload> {
  return request("/slack/conversations", {
    label: "Couldn't load your Slack channels",
  });
}

export function fetchConversationInfo(id: string): Promise<ConversationInfo> {
  return request(channelPath(id), { label: "Couldn't load this channel" });
}

export function fetchMessages(
  id: string,
  opts: { before?: string; thread?: string; read?: boolean } = {},
): Promise<MessagesPage> {
  const params = new URLSearchParams();
  if (opts.before) params.set("before", opts.before);
  if (opts.read) params.set("read", "1");
  if (opts.thread) {
    params.set("thread_ts", opts.thread);
    params.set("limit", "100");
  }
  const query = params.size ? `?${params}` : "";
  return request(`${channelPath(id)}/messages${query}`, {
    label: "Couldn't load messages",
  });
}

/** A thread's first message, which a thread's own page leaves out. */
export async function fetchThreadParent(
  id: string,
  thread: string,
): Promise<ChannelMessage | null> {
  const params = new URLSearchParams({
    thread_ts: thread,
    parent: "1",
    limit: "1",
  });
  const page: MessagesPage = await request(
    `${channelPath(id)}/messages?${params}`,
    { label: "Couldn't load the thread" },
  );
  return page.messages.find((message) => message.ts === thread) ?? null;
}

/** A file uploaded to Slack, waiting for the message that shares it. */
export interface UploadedFile {
  id: string;
  title: string;
}

/** What the server takes to post: a reply names its thread's parent. */
export interface PostMessageBody {
  text: string;
  thread_ts?: string;
  /** A reply also sent to the channel. */
  broadcast?: boolean;
  /** Uploaded files to share with the text as their comment. */
  files?: UploadedFile[];
}

export function postMessage(
  id: string,
  text: string,
  thread?: { ts: string; broadcast?: boolean },
  files: UploadedFile[] = [],
): Promise<{ ok: boolean; ts?: string }> {
  const body: PostMessageBody = { text };
  if (thread) {
    body.thread_ts = thread.ts;
    body.broadcast = !!thread.broadcast;
  }
  if (files.length) body.files = files;
  return request(`${channelPath(id)}/messages`, {
    method: "POST",
    body,
    label: "Couldn't send the message",
  });
}

/** Slack's limit for one uploaded file. */
export const SLACK_UPLOAD_MAX_BYTES = 20 * 1024 * 1024;

const uploadResponse = z.object({
  id: z.string().optional(),
  title: z.string().optional(),
  error: z.string().optional(),
});

/** Send one file to Slack; the next message shares it. The body is the file
 *  itself, so a large one is not read into the page first. */
export async function uploadFile(
  id: string,
  file: File,
): Promise<UploadedFile> {
  if (file.size > SLACK_UPLOAD_MAX_BYTES)
    throw new Error(`${file.name} is too large (20 MB max)`);
  const res = await fetch(`${BASE}${channelPath(id)}/uploads`, {
    method: "POST",
    headers: {
      "x-file-name": encodeURIComponent(file.name || "file"),
      "content-type": file.type || "application/octet-stream",
    },
    body: file,
  });
  const parsed = uploadResponse.safeParse(await res.json().catch(() => null));
  const body = parsed.success ? parsed.data : null;
  if (!res.ok || !body?.id)
    throw new Error(body?.error || `Couldn't upload ${file.name}`);
  return { id: body.id, title: body.title || file.name };
}

export function editMessage(
  id: string,
  ts: string,
  text: string,
): Promise<{ ok: boolean; text: string; source: string }> {
  return request(`${channelPath(id)}/messages`, {
    method: "PATCH",
    body: { ts, text },
    label: "Couldn't save the edit",
  });
}

export function deleteMessage(
  id: string,
  ts: string,
): Promise<{ ok: boolean }> {
  return request(`${channelPath(id)}/messages?ts=${encodeURIComponent(ts)}`, {
    method: "DELETE",
    label: "Couldn't delete the message",
  });
}

export type { BrowseChannel } from "../../../shared/slack-browse";
export type { ScheduledMessage } from "../../../shared/slack-scheduled";
export type {
  ChannelDetails,
  ChannelMember,
} from "../../../shared/slack-channel-details";
export type { SlackSelf } from "../../../shared/slack-status";
export type {
  SlackPerson,
  SlackPersonStatus,
} from "../../../shared/slack-person";

/** Every public channel in the workspace (Browse channels). */
export function fetchBrowseChannels(): Promise<{
  channels: BrowseChannel[];
}> {
  return request("/slack/browse", { label: "Couldn't load the channel list" });
}

/** Join or leave a channel as the person. */
export function setMembership(
  id: string,
  join: boolean,
): Promise<{ ok: boolean }> {
  return request(`${channelPath(id)}/membership`, {
    method: "POST",
    body: { join },
    label: join ? "Couldn't join the channel" : "Couldn't leave the channel",
  });
}

export function markRead(id: string, ts: string): Promise<{ ok: boolean }> {
  return request(`${channelPath(id)}/read`, {
    method: "POST",
    body: { ts },
    label: "Couldn't mark the channel read",
  });
}

export function setReaction(
  id: string,
  ts: string,
  name: string,
  remove: boolean,
): Promise<{ ok: boolean }> {
  return request(`${channelPath(id)}/reactions`, {
    method: "POST",
    body: { ts, name, remove },
    label: "Couldn't react",
  });
}

export function fetchPermalink(
  id: string,
  ts: string,
): Promise<{ url: string }> {
  return request(`${channelPath(id)}/permalink?ts=${encodeURIComponent(ts)}`, {
    label: "Couldn't get the message link",
  });
}

/** A conversation's own Slack link. */
export function fetchConversationLink(id: string): Promise<{ url: string }> {
  return request(`${channelPath(id)}/permalink`, {
    label: "Couldn't get the conversation link",
  });
}

/** A thread you are in, as the Threads page shows it. */
export interface ThreadSummary {
  channelId: string;
  /** The conversation's name, or the person's for a direct message. */
  channelName: string;
  isDirect: boolean;
  parent: ChannelMessage;
  /** The latest replies, oldest first. */
  latest: ChannelMessage[];
  replyCount: number;
  latestReply: string;
}

/** A message you sent, as Drafts & sent lists it. */
export interface SentMessage {
  channelId: string;
  channelName: string;
  isDirect: boolean;
  ts: string;
  /** The thread it replied in. */
  threadTs?: string;
  text: string;
}

export function fetchThreads(fresh = false): Promise<{
  threads: ThreadSummary[];
}> {
  return request(`/slack/threads${fresh ? "?fresh=1" : ""}`, {
    label: "Couldn't load your threads",
  });
}

export function fetchSent(): Promise<{ messages: SentMessage[] }> {
  return request("/slack/sent", { label: "Couldn't load sent messages" });
}

/** A message file's preview as an <img> source. */
export function fileSrc(thumb: string): string {
  return `${BASE_PATH}${thumb}`;
}

/** A message Search found, with the conversation it is in. */
export interface SearchResult {
  channelId: string;
  channelName: string;
  isDirect: boolean;
  /** The thread it replied in. */
  threadTs?: string;
  message: ChannelMessage;
}

export interface SearchResultsPage {
  results: SearchResult[];
  total: number;
  page: number;
  pages: number;
}

export function searchMessages(
  query: string,
  opts: { page?: number; sort?: "score" | "timestamp" } = {},
): Promise<SearchResultsPage> {
  const params = new URLSearchParams({ q: query });
  if (opts.page && opts.page > 1) params.set("page", String(opts.page));
  if (opts.sort === "timestamp") params.set("sort", "timestamp");
  return request(`/slack/search?${params}`, { label: "Couldn't search Slack" });
}

/** A file Search's Files tab found: who shared it and when (Unix
 *  seconds). */
export interface FoundFile {
  file: MessageFile;
  userName?: string;
  at: number;
}

export interface FileResultsPage {
  files: FoundFile[];
  total: number;
  page: number;
  pages: number;
}

export function searchFiles(
  query: string,
  opts: { page?: number; sort?: "score" | "timestamp" } = {},
): Promise<FileResultsPage> {
  const params = new URLSearchParams({ q: query });
  if (opts.page && opts.page > 1) params.set("page", String(opts.page));
  if (opts.sort === "timestamp") params.set("sort", "timestamp");
  return request(`/slack/search/files?${params}`, {
    label: "Couldn't search files",
  });
}

/** Messages that mention you, newest first (Activity). */
export function fetchActivity(): Promise<{ items: SearchResult[] }> {
  return request("/slack/activity", { label: "Couldn't load your mentions" });
}

const people = new Map<string, Promise<SlackPerson>>();

/** A person's profile card, fetched once per page load (the server keeps
 *  presence fresh for a minute; the card asks again after an error). */
export function fetchPerson(id: string): Promise<SlackPerson> {
  let pending = people.get(id);
  if (!pending) {
    pending = request<SlackPerson>(`/slack/people/${encodeURIComponent(id)}`, {
      label: "Couldn't load this profile",
    });
    people.set(id, pending);
    pending.catch(() => people.delete(id));
  }
  return pending;
}

/** Presence and status emoji for the people in your direct messages. */
export function fetchPeopleStatus(
  ids: readonly string[],
): Promise<{ people: SlackPersonStatus[] }> {
  return request(`/slack/people?ids=${ids.map(encodeURIComponent).join(",")}`, {
    label: "Couldn't load who is around",
  });
}

/** A channel's topic, description and members. */
export function fetchChannelDetails(id: string): Promise<ChannelDetails> {
  return request(`${channelPath(id)}/details`, {
    label: "Couldn't load this channel's details",
  });
}

/** A channel's bookmarks and pinned messages. */
export interface ChannelPins {
  bookmarks: ChannelBookmark[];
  pins: ChannelMessage[];
  /** The Slack grant is older than the scopes pins need. */
  reconnect: boolean;
}

export function fetchChannelPins(id: string): Promise<ChannelPins> {
  return request(`${channelPath(id)}/pins`, {
    label: "Couldn't load pins",
  });
}

/** Change a channel's topic or description as the person. */
export function setChannelText(
  id: string,
  body: ChannelTextBody,
): Promise<{ ok: boolean }> {
  return request(`${channelPath(id)}/text`, {
    method: "POST",
    body,
    label:
      body.field === "topic"
        ? "Couldn't change the topic"
        : "Couldn't change the description",
  });
}

/** Open a direct message (one person) or a group message, or find the one
 *  you already have. */
export function openConversation(users: readonly string[]): Promise<{
  id: string;
}> {
  return request("/slack/conversations/open", {
    method: "POST",
    body: { users },
    label: "Couldn't start the conversation",
  });
}

/** Messages Slack will send later, soonest first. */
export function fetchScheduled(): Promise<{ messages: ScheduledMessage[] }> {
  return request("/slack/scheduled", {
    label: "Couldn't load scheduled messages",
  });
}

/** Have Slack send `text` in `id` at `postAt` (Unix seconds). */
export function scheduleMessage(
  id: string,
  text: string,
  postAt: number,
  thread?: string,
): Promise<{ ok: boolean }> {
  return request(`${channelPath(id)}/schedule`, {
    method: "POST",
    body: thread ? { text, postAt, thread_ts: thread } : { text, postAt },
    label: "Couldn't schedule the message",
  });
}

/** Cancel a scheduled message before it goes. */
export function cancelScheduled(
  channelId: string,
  id: string,
): Promise<{ ok: boolean }> {
  return request("/slack/scheduled", {
    method: "DELETE",
    body: { channelId, id },
    label: "Couldn't cancel the scheduled message",
  });
}

/** Forward the message at `ts` in `from` to `target`, with a note. */
export function forwardMessage(
  target: string,
  body: ForwardBody,
): Promise<{ ok: boolean }> {
  return request(`${channelPath(target)}/forward`, {
    method: "POST",
    body,
    label: "Couldn't forward the message",
  });
}

/** Create a channel; its id and the name Slack gave it. */
export function createChannel(
  body: CreateChannelBody,
): Promise<{ id: string; name: string }> {
  return request("/slack/channels", {
    method: "POST",
    body,
    label: "Couldn't create the channel",
  });
}

/** Pin a message to its conversation, or take the pin off. */
export function pinMessage(
  id: string,
  ts: string,
  unpin: boolean,
): Promise<{ ok: boolean }> {
  return request(`${channelPath(id)}/pin`, {
    method: "POST",
    body: { ts, unpin },
    label: unpin ? "Couldn't unpin the message" : "Couldn't pin the message",
  });
}

/** Have Slack remind the person of a message at `at` (Unix seconds). */
export function remindMessage(
  id: string,
  ts: string,
  at: number,
): Promise<{ ok: boolean }> {
  return request(`${channelPath(id)}/remind`, {
    method: "POST",
    body: { ts, at },
    label: "Couldn't set the reminder",
  });
}

const customEmojiSchema = z.object({
  emoji: z.array(z.object({ name: z.string(), url: z.string() })),
});

/** The workspace's own emoji, by name and image. */
export async function fetchCustomEmoji(): Promise<
  z.infer<typeof customEmojiSchema>["emoji"]
> {
  const reply = await request<unknown>("/slack/emoji", {
    label: "Couldn't load your workspace's emoji",
  });
  return customEmojiSchema.parse(reply).emoji;
}

/** You: your card, status, and whether you set yourself away. */
/** The emoji picker's full standard set, in Slack's categories. */
export function fetchEmojiCatalog(): Promise<EmojiCatalogPayload> {
  return request<EmojiCatalogPayload>("/slack/emoji/standard", {
    label: "Couldn't load emoji",
  });
}

export function fetchSelf(): Promise<SlackSelf> {
  return request<SlackSelf>("/slack/me", {
    label: "Couldn't load your status",
  });
}

/** Set your Slack status; empty text and emoji clear it. */
export function setStatus(body: StatusBody): Promise<{ ok: boolean }> {
  return request("/slack/me/status", {
    method: "POST",
    body,
    label: "Couldn't update your status",
  });
}

/** Set yourself away, or back to active. */
export function setAway(away: boolean): Promise<{ ok: boolean }> {
  return request("/slack/me/presence", {
    method: "POST",
    body: { away },
    label: away ? "Couldn't set you away" : "Couldn't set you active",
  });
}
