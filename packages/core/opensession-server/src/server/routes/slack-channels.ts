/**
 * Slack channel Conversation tab (the Plain-thread sibling for slack-channel
 * feed workspaces): paginated channel history + post-a-message. Human-gated
 * browser routes — agent runs post through the slack MCP instead.
 *
 * Identity: reads use the signed-in caller's Slack grant when they have one
 * (their visibility, incl. private channels), bot token otherwise. POSTING
 * requires the caller's own grant — messages appear AS THEM (that's the
 * point); without a grant the route 403s with a pointer to the Account page.
 */
import { z } from "zod";
import type { BrowseChannel } from "../../shared/slack-browse";
import type { SlackPerson } from "../../shared/slack-person";
import type { ScheduledMessage } from "../../shared/slack-scheduled";
import type { SlackMessageFile } from "../../agents/slack/message-view";
import {
  sortMembers,
  type ChannelDetails,
  type ChannelMember,
} from "../../shared/slack-channel-details";
import { embedFor } from "../../shared/slack-embed";
import type { RouteContext } from "./context";
import {
  SLACK_THREAD_TARGET,
  slackThreadOption,
  type SlackThreadTarget,
} from "../slack-thread-target";
import { configuredIntegration } from "../config";
import {
  mergeSlackChannels,
  slackChannelsForUser,
  type SlackChannelOption,
} from "../../agents/slack/channel-directory";

export type { SlackChannelOption };

export function configuredSlackChannels(): SlackChannelOption[] {
  const names = configuredIntegration("slack").channelNames;
  if (!names || typeof names !== "object" || Array.isArray(names)) return [];
  return Object.entries(names)
    .filter(
      ([id, name]) =>
        /^C[A-Z0-9]+$/.test(id) && typeof name === "string" && name.trim(),
    )
    .map(([id, name]) => ({ id, name: String(name).trim() }));
}

export function defaultSlackChannel(
  channels: SlackChannelOption[],
): string | undefined {
  return (
    channels.find((channel) => channel.name.toLowerCase() === "os")?.id ||
    channels.find((channel) => channel.name.toLowerCase() === "engineering")
      ?.id ||
    channels[0]?.id
  );
}

/** The isolated demo instance has no Slack grant, so the composer would
 *  offer nothing to search. A short synthetic directory stands in. */
function demoSlackChannels(): SlackChannelOption[] {
  return [
    "announcements",
    "design",
    "engineering",
    "general",
    "help-center",
    "launches",
    "proj-onboarding",
    "proj-search",
    "random",
    "support",
  ].map((name, index) => ({
    id: `CDEMO${String(index + 1).padStart(4, "0")}`,
    name,
  }));
}

function callerOf(ctx: Pick<RouteContext, "authUser">): string | undefined {
  return ctx.authUser?.login || ctx.authUser?.name || undefined;
}

const SLACK_TS = /^\d+\.\d+$/;

/** An edit: the message's ts and its new text. */
export const EditMessageBody = z.object({
  ts: z.string().regex(SLACK_TS),
  text: z.string().trim().min(1),
});

/** A file the composer uploaded, shared with the message that sends it. */
const SharedFile = z.object({
  id: z.string().regex(/^F[A-Z0-9]+$/),
  title: z.string().trim().min(1).max(255),
});

/** A post: text, files reserved through /uploads, or both. */
/** Join or leave a channel. */
export const MembershipBody = z.object({ join: z.boolean() });

/** Open a direct message (one person) or a group message (up to eight). */
export const OpenConversationBody = z.object({
  users: z
    .array(z.string().regex(/^[UW][A-Z0-9]+$/))
    .min(1)
    .max(8),
});

export const PostMessageBody = z
  .object({
    text: z.string().trim().default(""),
    thread_ts: z.string().regex(SLACK_TS).optional(),
    broadcast: z.boolean().optional(),
    files: z.array(SharedFile).max(10).default([]),
  })
  .refine((body) => body.text || body.files.length, "text or files required");

/** The name an upload carries in its header, made safe for Slack. */
export function uploadFileName(header: string | null): string | undefined {
  if (!header) return undefined;
  let name: string;
  try {
    name = decodeURIComponent(header);
  } catch {
    return undefined;
  }
  const base = name
    .split(/[\\/]/)
    .pop()
    ?.replace(/[\u0000-\u001f]/g, "")
    .trim();
  return base ? base.slice(0, 255) : undefined;
}

/** Slack search for messages that mention `self`, not counting their own. */
export function mentionsQuery(self: string): string {
  return `<@${self}> -from:<@${self}>`;
}

/** Search matches as the web shows them: each message with the
 *  conversation it is in, named for a person (a DM) or the group. */
async function searchResultViews(
  caller: string,
  grantToken: string,
  found: import("../../agents/slack/search").SearchPage,
) {
  const { messageConverter } = await import("../../agents/slack/message-view");
  const { resolveSlackUser } = await import("../../agents/slack/slack-api");
  const { groupMessageView } = await import("../../agents/slack/conversations");
  const convert = await messageConverter(caller, grantToken);
  const results = [];
  for (const { found: hit, raw } of found.matches) {
    const message = await convert(raw, { inThread: true });
    if (!message) continue;
    const channel = (raw as { channel?: { is_mpim?: boolean } }).channel;
    const channelName = channel?.is_mpim
      ? (
          await groupMessageView(
            hit.channelId,
            hit.channelName,
            caller,
            grantToken,
          )
        ).name
      : hit.isDirect && /^U[A-Z0-9]+$/.test(hit.channelName)
        ? (await resolveSlackUser(hit.channelName).catch(() => null))?.name ||
          hit.channelName
        : hit.channelName;
    results.push({
      channelId: hit.channelId,
      channelName,
      isDirect: hit.isDirect,
      ...(hit.threadTs ? { threadTs: hit.threadTs } : {}),
      message,
    });
  }
  return results;
}

/** Slack's refusal to create a channel, in one sentence. */
export function createChannelError(error?: string): string {
  if (error === "name_taken") return "That name is taken";
  if (error === "invalid_name" || error === "invalid_name_specials")
    return "Use letters, numbers, hyphens and underscores";
  if (error === "restricted_action")
    return "Your workspace lets only some people create channels";
  if (error === "missing_scope")
    return "Reconnect Slack in Settings, Connections to create private channels here";
  return "Couldn't create the channel";
}

/** Slack's refusal to schedule a message, in one sentence. */
export function scheduleError(error?: string): string {
  if (error === "time_in_past") return "Pick a time in the future";
  if (error === "time_too_far") return "Slack schedules up to 120 days ahead";
  if (error === "not_in_channel") return "Join the channel to schedule here";
  if (error === "missing_scope")
    return "Reconnect Slack in Settings, Connections to schedule messages here";
  return "Couldn't schedule the message";
}

/** Slack's refusal to open a conversation, in one sentence. */
export function openConversationError(error?: string): string {
  if (error === "missing_scope")
    return "Reconnect Slack in Settings, Connections to start new conversations here";
  if (error === "user_not_found" || error === "user_disabled")
    return "Someone in that list isn't in the workspace any more";
  if (error === "too_many_users")
    return "A group message takes up to eight people";
  return "Couldn't start the conversation";
}

/** Slack's refusal of a topic or description change, in one sentence. */
export function channelTextError(
  field: "topic" | "purpose",
  error?: string,
): string {
  const what = field === "topic" ? "topic" : "description";
  if (error === "missing_scope")
    return `Reconnect Slack in Settings, Connections to change the ${what} here`;
  if (error === "not_in_channel")
    return `Join the channel to change its ${what}`;
  if (error === "is_archived") return "This channel is archived";
  if (error === "restricted_action" || error === "cant_update_topic")
    return `Only some people can change this channel's ${what}`;
  return `Couldn't change the ${what}`;
}

/** Slack's refusal of a join or a leave, as one short sentence. */
export function membershipError(join: boolean, error?: string): string {
  if (error === "missing_scope")
    return join
      ? "Reconnect Slack in Settings, Connections to join channels from here"
      : "Reconnect Slack in Settings, Connections to leave this channel from here";
  if (error === "cant_leave_general")
    return "Everyone stays in the workspace's general channel";
  if (error === "is_archived") return "This channel is archived";
  if (error === "method_not_supported_for_channel_type")
    return join
      ? "A private channel needs an invite to join"
      : "Leave this one in Slack";
  return join ? "Couldn't join the channel" : "Couldn't leave the channel";
}

/** Slack's refusals of an edit or a delete, as one short sentence. */
export function messageChangeError(
  error: string | undefined,
  action: "edit" | "delete",
): string {
  switch (error) {
    case "cant_update_message":
    case "cant_delete_message":
      return `Slack doesn't let you ${action} this message`;
    case "edit_window_closed":
      return "The time to edit this message has passed";
    case "message_not_found":
      return "This message is gone";
    case "msg_too_long":
      return "That message is too long";
    case "missing_scope":
      return `Reconnect Slack in Settings, Connections to ${action} from here`;
    default:
      return action === "edit"
        ? "Couldn't save the edit"
        : "Couldn't delete the message";
  }
}

/** `raw` when it names a file on Slack's own file host, else undefined. */
export function slackFileUrl(raw: string | null): string | undefined {
  if (!raw) return undefined;
  try {
    const parsed = new URL(raw);
    if (parsed.protocol !== "https:") return undefined;
    if (parsed.hostname !== "files.slack.com") return undefined;
    return parsed.toString();
  } catch {
    return undefined;
  }
}

/** The demo instance's Slack sidebar: a few channels and people. */
/** The demo's people, for their profile cards. */
function rosterPerson(
  id: string,
  name: string,
  presence: "active" | "away",
  status: { statusEmoji?: string; statusText?: string } = {},
): SlackPerson {
  return {
    id,
    name,
    tz: "Europe/Amsterdam",
    tzOffset: 3600,
    presence,
    isBot: false,
    deleted: false,
    ...status,
  };
}

function demoPerson(userId: string): SlackPerson | undefined {
  const people: Record<string, SlackPerson> = {
    UDEMOADA: {
      id: "UDEMOADA",
      name: "Ada Lovelace",
      displayName: "ada",
      title: "Staff engineer",
      tz: "Europe/London",
      tzOffset: 0,
      statusText: "Heads down on the release",
      statusEmoji: "🎧",
      presence: "active",
      isBot: false,
      deleted: false,
    },
    UDEMOGRACE: {
      id: "UDEMOGRACE",
      name: "Grace Hopper",
      title: "Engineering manager",
      tz: "America/New_York",
      tzOffset: -18000,
      presence: "away",
      isBot: false,
      deleted: false,
    },
    UDEMOALAN: {
      id: "UDEMOALAN",
      name: "Alan Turing",
      title: "Research engineer",
      tz: "Asia/Tokyo",
      tzOffset: 32400,
      statusText: "Travelling",
      statusEmoji: "✈️",
      presence: "away",
      isBot: false,
      deleted: false,
    },
    UDEMOYOU: {
      id: "UDEMOYOU",
      name: "You",
      tz: "Europe/Amsterdam",
      tzOffset: 3600,
      presence: "active",
      isBot: false,
      deleted: false,
    },
    // The demo's people directory (the "@" list, People search).
    UDEMO0001: rosterPerson("UDEMO0001", "Alex Kim", "away"),
    UDEMO0002: rosterPerson("UDEMO0002", "Jamie Rivera", "active", {
      statusEmoji: "🗓️",
      statusText: "In meetings",
    }),
    UDEMO0003: rosterPerson("UDEMO0003", "Morgan Lee", "active"),
    UDEMO0004: rosterPerson("UDEMO0004", "Sam Patel", "away", {
      statusEmoji: "🌴",
      statusText: "Out until Monday",
    }),
  };
  const person = people[userId];
  if (userId !== "UDEMOYOU" || !person) return person;
  if (demoSelf.statusText) person.statusText = demoSelf.statusText;
  if (demoSelf.statusEmoji) person.statusEmoji = demoSelf.statusEmoji;
  if (demoSelf.away) person.presence = "away";
  return person;
}

/** The demo person's own status and presence, as they last set them. */
const demoSelf = {
  statusText: "",
  statusEmoji: "",
  statusCode: "",
  statusExpiresAt: 0,
  away: false,
  /** The demo reader has notifications paused for the next two hours. */
  pausedFor: 2 * 3600,
};

/** The demo's scheduled messages, as the reader schedules and cancels. */
const demoScheduled: ScheduledMessage[] = [];
let demoScheduledSeeded = false;

function demoScheduledList(): ScheduledMessage[] {
  if (!demoScheduledSeeded) {
    demoScheduledSeeded = true;
    const tomorrow = new Date();
    tomorrow.setDate(tomorrow.getDate() + 1);
    tomorrow.setHours(9, 0, 0, 0);
    demoScheduled.push(
      {
        id: "QDEMO0001",
        channelId: "CDEMO0002",
        postAt: Math.floor(tomorrow.getTime() / 1000),
        text: "Morning! Release notes are in the doc, please give them a read.",
      },
      {
        id: "QDEMO0002",
        channelId: "DDEMO0002",
        postAt: Math.floor(Date.now() / 1000) + 2 * 3600,
        text: "Reminder: the design review moved to Thursday.",
      },
    );
  }
  return [...demoScheduled].sort((a, b) => a.postAt - b.postAt);
}

/** Demo conversations started since the demo began. */
const demoOpened: Array<{
  id: string;
  name: string;
  kind: "dm" | "group";
  userId?: string;
  users: string;
}> = [];

/** The demo's answer to opening a conversation with `users`. */
async function demoOpen(users: string[]): Promise<string> {
  const key = [...users].sort().join(",");
  const existing =
    key === "UDEMOADA"
      ? "DDEMO0001"
      : key === "UDEMOGRACE"
        ? "DDEMO0002"
        : demoOpened.find((c) => c.users === key)?.id;
  if (existing) return existing;
  const { demoSlackMentionUsers } =
    await import("../../agents/slack/user-directory");
  const roster = new Map(demoSlackMentionUsers().map((u) => [u.id, u.name]));
  const names = users.map((id) => roster.get(id) ?? id);
  const one = users.length === 1;
  const opened = {
    id: `${one ? "D" : "G"}DEMO${String(demoOpened.length + 10).padStart(4, "0")}`,
    name: names.join(", "),
    kind: one ? ("dm" as const) : ("group" as const),
    ...(one ? { userId: users[0] } : {}),
    users: key,
  };
  demoOpened.push(opened);
  return opened.id;
}

/** Demo topics and descriptions changed since the demo started. */
const demoText = new Map<string, string>();

/** A demo channel's bookmarks and pins: #design has both. */
function demoPins(channelId: string) {
  // The direct message with Ada has her first message pinned.
  if (channelId === "DDEMO0001")
    return {
      bookmarks: [],
      pins: demoHistory(channelId).slice(0, 1),
      reconnect: false,
    };
  if (channelId !== "CDEMO0001")
    return { bookmarks: [], pins: [], reconnect: false };
  const history = demoHistory(channelId);
  return {
    bookmarks: [
      {
        id: "BkDEMO1",
        title: "Design system",
        link: "https://example.test/design-system",
      },
      { id: "BkDEMO2", title: "Crit notes", link: "https://example.test/crit" },
    ],
    pins: history.filter((m) => m.pinned).reverse(),
    reconnect: false,
  };
}

/** A demo channel's details panel. */
function demoDetails(channelId: string): ChannelDetails | undefined {
  // The group message: you, Alan and Grace.
  if (channelId === "GDEMO0001")
    return {
      topic: "",
      purpose: "",
      members: sortMembers(
        [
          { id: "UDEMOYOU", name: "You" },
          { id: "UDEMOALAN", name: "Alan Turing" },
          { id: "UDEMOGRACE", name: "Grace Hopper" },
        ],
        "UDEMOYOU",
      ),
      memberCount: 3,
      truncated: false,
    };
  const channel = demoBrowse().find((c) => c.id === channelId);
  if (!channel) return undefined;
  const members: ChannelMember[] = [
    { id: "UDEMOYOU", name: "You" },
    { id: "UDEMOADA", name: "Ada Lovelace" },
    { id: "UDEMOALAN", name: "Alan Turing" },
    { id: "UDEMOGRACE", name: "Grace Hopper" },
    { id: "UDEMO0001", name: "Alex Kim" },
    { id: "UDEMO0002", name: "Jamie Rivera" },
    { id: "UDEMO0003", name: "Morgan Lee" },
    { id: "UDEMO0004", name: "Sam Patel" },
  ];
  return {
    topic:
      demoText.get(`${channelId}:topic`) ??
      (channel.name === "design" ? "Crit is Thursday at 2" : ""),
    purpose: demoText.get(`${channelId}:purpose`) ?? channel.purpose,
    created: Math.floor(Date.now() / 1000) - 400 * 86400,
    members: sortMembers(
      channel.member ? members : members.slice(1),
      "UDEMOYOU",
    ),
    memberCount: channel.memberCount,
    truncated: false,
  };
}

/** Channels made in the demo since it started. */
const demoCreated: Array<{ id: string; name: string; private: boolean }> = [];

/** Demo channels joined (true) or left (false) since the demo started. */
const demoMembership = new Map<string, boolean>();

/** The demo workspace's public channels: the first five are the reader's. */
function demoBrowse(): BrowseChannel[] {
  const channels: Array<[string, number, string]> = [
    ["design", 12, "Critique, mocks and the design system"],
    ["engineering", 24, "Builds, reviews and releases"],
    ["general", 58, "Company-wide news"],
    ["launches", 31, "What shipped and what is next"],
    ["support", 9, "Customer questions that need an engineer"],
    ["random", 52, "Anything goes"],
    ["research", 7, "Papers, notes and experiments"],
    ["hiring", 6, "Open roles and interview loops"],
    ["design-crit", 5, "Weekly crit, bring a work in progress"],
    ["marketing", 14, ""],
  ];
  return channels.map(([name, memberCount, purpose], index) => {
    const id = `CDEMO${String(index + 1).padStart(4, "0")}`;
    const own = index < 5;
    const member = demoMembership.get(id) ?? own;
    return {
      id,
      name,
      purpose,
      memberCount: memberCount + (member === own ? 0 : member ? 1 : -1),
      member,
    };
  });
}

/** A demo channel's unread flag and latest message, read once `demoReads`
 *  has a mark at or past it. */
function demoUnread(id: string, startsUnread: boolean, now: number) {
  if (!startsUnread) return { unread: false };
  const latestTs = `${Math.floor(now / 3600) * 3600 - 600}.000000`;
  const read = demoReads.get(id);
  return { unread: !read || Number(read) < Number(latestTs), latestTs };
}

function demoConversations() {
  const now = Date.now() / 1000;
  return {
    directMessages: true,
    conversations: [
      ...demoCreated.map((channel) => ({
        id: channel.id,
        name: channel.name,
        kind: channel.private ? ("private" as const) : ("channel" as const),
        unread: false,
      })),
      ...demoBrowse()
        .filter((channel) => channel.member)
        .map((channel) => ({
          id: channel.id,
          name: channel.name,
          kind: "channel" as const,
          // Unread until read past the latest message, as Slack reports it.
          ...demoUnread(
            channel.id,
            channel.name === "engineering" || channel.name === "launches",
            now,
          ),
        })),
      {
        id: "DDEMO0001",
        name: "Ada Lovelace",
        kind: "dm" as const,
        userId: "UDEMOADA",
        unread: true,
        unreadCount: 2,
        latestTs: String(now - 120),
      },
      {
        id: "GDEMO0001",
        name: "Alan Turing, Grace Hopper",
        kind: "group" as const,
        members: [{ name: "Alan Turing" }, { name: "Grace Hopper" }],
        latestTs: String(now - 900),
      },
      ...demoOpened.map(({ users: _users, ...conversation }) => ({
        ...conversation,
        latestTs: String(now - 30),
      })),
      {
        id: "DDEMO0002",
        name: "Grace Hopper",
        kind: "dm" as const,
        userId: "UDEMOGRACE",
        latestTs: String(now - 7200),
      },
    ],
  };
}

export {
  messageFiles,
  type SlackMessageFile,
} from "../../agents/slack/message-view";

export async function slackChannelsPayload(
  ctx: Pick<RouteContext, "authUser">,
  opts: {
    /** Add every channel the caller is a member of after the configured
     *  ones. The composer wants this; memory scopes want only the curated
     *  list. */
    everyChannel?: boolean;
    /** Preferred channel, when the feature has its own setting for one. */
    defaultChannel?: string;
    /** The Slack thread the session started from: listed first and
     *  preselected, since a Slack-started session reports back there. */
    thread?: SlackThreadTarget;
  } = {},
) {
  const configured = configuredSlackChannels();
  const caller = ctx.authUser?.login || ctx.authUser?.name || undefined;
  const { mcpUserGrantToken } = await import("../mcp-oauth");
  const grantToken = caller ? mcpUserGrantToken("slack", caller) : undefined;
  // Drafts post as the bot, which carries files:write itself.
  const canUploadImages = Boolean(process.env.SLACK_BOT_TOKEN);
  const directory = !opts.everyChannel
    ? []
    : process.env.OPENSESSION_DEMO === "1"
      ? demoSlackChannels()
      : caller && grantToken
        ? await slackChannelsForUser(caller, grantToken)
        : [];
  const channels = mergeSlackChannels(configured, directory);
  const preferred = opts.thread
    ? SLACK_THREAD_TARGET
    : opts.defaultChannel &&
        channels.some((channel) => channel.id === opts.defaultChannel)
      ? opts.defaultChannel
      : defaultSlackChannel(configured) || channels[0]?.id;
  if (opts.thread) channels.unshift(slackThreadOption(opts.thread));
  return {
    channels,
    defaultChannel: preferred,
    canUploadImages,
  };
}

export async function handleSlackChannelRoutes(
  ctx: RouteContext,
): Promise<Response | undefined> {
  const { req, url, path } = ctx;

  if (path === "/api/slack/channels" && req.method === "GET") {
    return Response.json(await slackChannelsPayload(ctx));
  }

  // The composer's "@" picker. Signed-in only: it is the workspace roster.
  if (path === "/api/slack/users" && req.method === "GET") {
    // The demo instance runs without sign-in and without Slack.
    if (process.env.OPENSESSION_DEMO === "1") {
      const { demoSlackMentionUsers } =
        await import("../../agents/slack/user-directory");
      return Response.json({ users: demoSlackMentionUsers() });
    }
    if (!ctx.authUser?.login && !ctx.authUser?.name)
      return Response.json({ error: "Sign in first" }, { status: 401 });
    const { demoSlackMentionUsers, slackMentionUsers } =
      await import("../../agents/slack/user-directory");
    const users =
      process.env.OPENSESSION_DEMO === "1"
        ? demoSlackMentionUsers()
        : await slackMentionUsers();
    return Response.json({ users });
  }

  // The emoji picker's full standard set in Slack's categories. The same
  // for everyone, so it needs no grant; custom emoji are /api/slack/emoji.
  if (path === "/api/slack/emoji/standard" && req.method === "GET") {
    const { standardEmojiCatalog } = await import("../../agents/slack/emoji");
    return Response.json(
      { standard: standardEmojiCatalog() },
      { headers: { "cache-control": "private, max-age=3600" } },
    );
  }

  // The Channels place: the caller's own Slack sidebar, through their grant.
  if (path === "/api/slack/conversations" && req.method === "GET") {
    // The demo instance runs without sign-in and without Slack.
    if (process.env.OPENSESSION_DEMO === "1")
      return Response.json({ connected: true, ...demoConversations() });
    const caller = callerOf(ctx);
    if (!caller)
      return Response.json({ error: "Sign in first" }, { status: 401 });
    const { mcpUserGrantToken } = await import("../mcp-oauth");
    const grantToken = mcpUserGrantToken("slack", caller);
    if (!grantToken)
      return Response.json({
        connected: false,
        conversations: [],
        directMessages: false,
      });
    try {
      const { slackConversationsForUser } =
        await import("../../agents/slack/conversations");
      return Response.json({
        connected: true,
        ...(await slackConversationsForUser(caller, grantToken)),
      });
    } catch (e: any) {
      return Response.json(
        { error: e?.message || "Slack did not answer" },
        { status: 502 },
      );
    }
  }

  // A Slack file (an image or a video in a message) fetched with the
  // caller's grant: Slack serves private files only with a token, so the
  // browser cannot load them itself. Only Slack's own file host is fetched.
  // A video streams: the browser's Range goes through and Slack's partial
  // answer comes back as it is, so playback starts at once and can seek.
  if (path === "/api/slack/file" && req.method === "GET") {
    const caller = callerOf(ctx);
    if (!caller) return new Response("Sign in first", { status: 401 });
    const target = slackFileUrl(url.searchParams.get("url"));
    if (!target) return new Response("Not a Slack file", { status: 400 });
    // `download=1` saves the file under `name`, of any type.
    const download =
      url.searchParams.get("download") === "1"
        ? (url.searchParams.get("name") || "file").replace(/[\\/\r\n"]/g, "_")
        : "";
    const { mcpUserGrantToken } = await import("../mcp-oauth");
    const tokens = [
      mcpUserGrantToken("slack", caller),
      process.env.SLACK_BOT_TOKEN,
    ].filter((token): token is string => !!token);
    const range = req.headers.get("range");
    for (const token of tokens) {
      const headers: Record<string, string> = {
        Authorization: `Bearer ${token}`,
      };
      if (range) headers.Range = range;
      const res = await fetch(target, { headers, redirect: "manual" }).catch(
        () => null,
      );
      // Slack answers a token without access with its login page, not 403.
      const type = res?.headers.get("content-type") || "";
      const shown = /^(image|video|audio)\//.test(type);
      if (!res?.ok || (!download && !shown) || /^text\/html/.test(type)) {
        await res?.body?.cancel().catch(() => {});
        continue;
      }
      const out = new Headers({
        // A download is saved, never opened as a page of this site.
        "Content-Type": download ? "application/octet-stream" : type,
        "Cache-Control": "private, max-age=86400",
        "X-Content-Type-Options": "nosniff",
      });
      if (download)
        out.set(
          "Content-Disposition",
          `attachment; filename*=UTF-8''${encodeURIComponent(download)}`,
        );
      for (const name of ["content-length", "content-range", "accept-ranges"]) {
        const value = res.headers.get(name);
        if (value) out.set(name, value);
      }
      return new Response(res.body, { status: res.status, headers: out });
    }
    return new Response("Not found", { status: 404 });
  }

  // Pin a message to its conversation, or take the pin off.
  const pinMatch = path.match(/^\/api\/slack\/channels\/([^/]+)\/pin$/);
  if (pinMatch && req.method === "POST") {
    const channelId = decodeURIComponent(pinMatch[1]!);
    const { PinBody, messageActionError } =
      await import("../../shared/slack-message-actions");
    const parsed = PinBody.safeParse(await req.json().catch(() => null));
    if (!parsed.success)
      return Response.json({ error: "ts required" }, { status: 400 });
    const { ts, unpin } = parsed.data;
    if (process.env.OPENSESSION_DEMO === "1") {
      const message = demoHistory(channelId).find((m) => m.ts === ts);
      if (!message)
        return Response.json({ error: "message_not_found" }, { status: 404 });
      if (unpin) delete message.pinned;
      else message.pinned = true;
      return Response.json({ ok: true });
    }
    const caller = callerOf(ctx);
    if (!caller)
      return Response.json({ error: "Sign in first" }, { status: 401 });
    const { mcpUserGrantToken } = await import("../mcp-oauth");
    const grantToken = mcpUserGrantToken("slack", caller);
    if (!grantToken)
      return Response.json(
        { error: "Connect your Slack account in Settings, Connections" },
        { status: 403 },
      );
    const { slackApiCall } = await import("../../agents/slack/slack-api");
    const res = await slackApiCall(
      unpin ? "pins.remove" : "pins.add",
      { channel: channelId, timestamp: ts },
      grantToken,
    ).catch(() => null);
    if (res?.ok || res?.error === "already_pinned" || res?.error === "no_pin") {
      const { forgetChannelPins } =
        await import("../../agents/slack/channel-pins");
      forgetChannelPins(caller, channelId);
      return Response.json({ ok: true });
    }
    return Response.json(
      { error: messageActionError("pin", res?.error) },
      { status: res?.error === "missing_scope" ? 403 : 502 },
    );
  }

  // Remind the person of a message later, as Slack's Remind me does.
  const remindMatch = path.match(/^\/api\/slack\/channels\/([^/]+)\/remind$/);
  if (remindMatch && req.method === "POST") {
    const channelId = decodeURIComponent(remindMatch[1]!);
    const { RemindBody, messageActionError, reminderText } =
      await import("../../shared/slack-message-actions");
    const parsed = RemindBody.safeParse(await req.json().catch(() => null));
    if (!parsed.success || parsed.data.at <= Date.now() / 1000)
      return Response.json(
        { error: "Pick a time in the future" },
        { status: 400 },
      );
    const { ts, at } = parsed.data;
    if (process.env.OPENSESSION_DEMO === "1") {
      if (!demoHistory(channelId).some((m) => m.ts === ts))
        return Response.json({ error: "message_not_found" }, { status: 404 });
      return Response.json({ ok: true });
    }
    const caller = callerOf(ctx);
    if (!caller)
      return Response.json({ error: "Sign in first" }, { status: 401 });
    const { mcpUserGrantToken } = await import("../mcp-oauth");
    const grantToken = mcpUserGrantToken("slack", caller);
    if (!grantToken)
      return Response.json(
        { error: "Connect your Slack account in Settings, Connections" },
        { status: 403 },
      );
    const { slackApiCall, slackApiGet, resolveSlackUser } =
      await import("../../agents/slack/slack-api");
    const [link, history] = await Promise.all([
      slackApiGet(
        "chat.getPermalink",
        { channel: channelId, message_ts: ts },
        grantToken,
      ).catch(() => null),
      slackApiGet(
        "conversations.history",
        { channel: channelId, latest: ts, inclusive: true, limit: 1 },
        grantToken,
      ).catch(() => null),
    ]);
    if (!link?.ok || typeof link.permalink !== "string")
      return Response.json(
        { error: "Couldn't find that message" },
        { status: 502 },
      );
    // A thread reply is not in the channel's history: name no author then.
    const first = history?.ok ? history.messages?.[0] : undefined;
    const raw = first?.ts === ts ? first : undefined;
    const author = raw?.user
      ? (await resolveSlackUser(raw.user).catch(() => null))?.name || "someone"
      : raw?.username || "someone";
    const res = await slackApiCall(
      "reminders.add",
      {
        text: reminderText(author, String(raw?.text || ""), link.permalink),
        time: at,
      },
      grantToken,
    ).catch(() => null);
    if (res?.ok) return Response.json({ ok: true });
    return Response.json(
      { error: messageActionError("remind", res?.error) },
      { status: res?.error === "missing_scope" ? 403 : 502 },
    );
  }

  const reactMatch = path.match(/^\/api\/slack\/channels\/([^/]+)\/reactions$/);
  if (
    reactMatch &&
    req.method === "POST" &&
    process.env.OPENSESSION_DEMO === "1"
  )
    return demoReaction(req, decodeURIComponent(reactMatch[1]!));
  if (reactMatch && req.method === "POST") {
    const caller = callerOf(ctx);
    const { mcpUserGrantToken } = await import("../mcp-oauth");
    const grantToken = caller ? mcpUserGrantToken("slack", caller) : undefined;
    if (!grantToken)
      return Response.json(
        {
          error: "Connect your Slack account in Settings, Connections to react",
        },
        { status: 403 },
      );
    const body = (await req.json().catch(() => null)) as {
      ts?: string;
      name?: string;
      remove?: boolean;
    } | null;
    const name = body?.name?.replace(/^:|:$/g, "");
    if (!body?.ts || !name)
      return Response.json({ error: "ts and name required" }, { status: 400 });
    const { slackApiCall } = await import("../../agents/slack/slack-api");
    const res = await slackApiCall(
      body.remove ? "reactions.remove" : "reactions.add",
      { channel: decodeURIComponent(reactMatch[1]!), timestamp: body.ts, name },
      grantToken,
    ).catch(() => null);
    if (
      res?.ok ||
      res?.error === "already_reacted" ||
      res?.error === "no_reaction"
    )
      return Response.json({ ok: true });
    return Response.json(
      {
        error:
          res?.error === "missing_scope"
            ? "Reconnect Slack in Settings, Connections to react from here"
            : res?.error || "reaction failed",
      },
      { status: res?.error === "missing_scope" ? 403 : 502 },
    );
  }

  // Threads and Sent: the person's own recent messages and the threads
  // they are in (agents/slack/my-threads.ts). `fresh=1` skips the cache.
  if (
    (path === "/api/slack/threads" || path === "/api/slack/sent") &&
    req.method === "GET"
  ) {
    const which = path.endsWith("threads") ? "threads" : "sent";
    if (process.env.OPENSESSION_DEMO === "1")
      return Response.json(
        which === "threads" ? { threads: demoThreads() } : demoSent(),
      );
    const caller = callerOf(ctx);
    if (!caller)
      return Response.json({ error: "Sign in first" }, { status: 401 });
    const { mcpUserGrantToken } = await import("../mcp-oauth");
    const grantToken = mcpUserGrantToken("slack", caller);
    if (!grantToken)
      return Response.json(
        { error: "Connect your Slack account in Settings, Connections" },
        { status: 403 },
      );
    try {
      const { myThreadsAndSent } =
        await import("../../agents/slack/my-threads");
      const { messageConverter, renderSlackText } =
        await import("../../agents/slack/message-view");
      const { resolveSlackUser } = await import("../../agents/slack/slack-api");
      const { customEmojiMap, emojifySlackText } =
        await import("../../agents/slack/emoji");
      const { sent, threads } = await myThreadsAndSent(caller, grantToken, {
        fresh: url.searchParams.get("fresh") === "1",
      });
      // A direct message's channel name is the other person's user id.
      const nameOf = async (name: string, isDirect: boolean) =>
        isDirect && /^U[A-Z0-9]+$/.test(name)
          ? (await resolveSlackUser(name).catch(() => ({ name }))).name
          : name;
      if (which === "threads") {
        const convert = await messageConverter(caller, grantToken);
        const out = [];
        for (const thread of threads) {
          const parent = await convert(thread.parent);
          if (!parent) continue;
          const latest = [];
          for (const reply of thread.latest) {
            const view = await convert(reply, { inThread: true });
            if (view) latest.push(view);
          }
          out.push({
            channelId: thread.channelId,
            channelName: await nameOf(thread.channelName, thread.isDirect),
            isDirect: thread.isDirect,
            parent,
            latest,
            replyCount: thread.replyCount,
            latestReply: thread.latestReply,
          });
        }
        return Response.json({ threads: out });
      }
      const custom = await customEmojiMap(grantToken);
      const emojify = (t: string) => emojifySlackText(t, custom);
      const out = [];
      for (const message of sent) {
        out.push({
          channelId: message.channelId,
          channelName: await nameOf(message.channelName, message.isDirect),
          isDirect: message.isDirect,
          ts: message.ts,
          ...(message.threadTs ? { threadTs: message.threadTs } : {}),
          text: await renderSlackText(message.text, emojify),
        });
      }
      return Response.json({ messages: out });
    } catch (e: any) {
      return Response.json(
        {
          error:
            e?.message === "missing_scope"
              ? "Reconnect Slack in Settings, Connections to see your threads"
              : e?.message || "Slack did not answer",
        },
        { status: 502 },
      );
    }
  }

  // Scheduled messages: list them, and cancel one.
  if (
    path === "/api/slack/scheduled" &&
    (req.method === "GET" || req.method === "DELETE")
  ) {
    const { CancelScheduledBody } =
      await import("../../shared/slack-scheduled");
    const cancel =
      req.method === "DELETE"
        ? CancelScheduledBody.safeParse(await req.json().catch(() => null))
        : undefined;
    if (cancel && !cancel.success)
      return Response.json({ error: "id required" }, { status: 400 });
    if (process.env.OPENSESSION_DEMO === "1") {
      if (cancel?.data) {
        const at = demoScheduled.findIndex((m) => m.id === cancel.data.id);
        if (at >= 0) demoScheduled.splice(at, 1);
        return Response.json({ ok: true });
      }
      return Response.json({ messages: demoScheduledList() });
    }
    const caller = callerOf(ctx);
    if (!caller)
      return Response.json({ error: "Sign in first" }, { status: 401 });
    const { mcpUserGrantToken } = await import("../mcp-oauth");
    const grantToken = mcpUserGrantToken("slack", caller);
    if (!grantToken)
      return Response.json(
        { error: "Connect your Slack account in Settings, Connections" },
        { status: 403 },
      );
    const { slackApiCall, slackApiGet } =
      await import("../../agents/slack/slack-api");
    if (cancel?.data) {
      const res = await slackApiCall(
        "chat.deleteScheduledMessage",
        {
          channel: cancel.data.channelId,
          scheduled_message_id: cancel.data.id,
        },
        grantToken,
      ).catch(() => null);
      return res?.ok
        ? Response.json({ ok: true })
        : Response.json(
            {
              error:
                res?.error === "invalid_scheduled_message_id"
                  ? "That message was already sent or cancelled"
                  : "Couldn't cancel the scheduled message",
            },
            { status: 502 },
          );
    }
    const data = await slackApiGet(
      "chat.scheduledMessages.list",
      { limit: 100 },
      grantToken,
    ).catch(() => null);
    if (!data?.ok)
      return Response.json(
        { error: "Couldn't load scheduled messages" },
        { status: 502 },
      );
    const { renderSlackText } = await import("../../agents/slack/message-view");
    const { customEmojiMap, emojifySlackText } =
      await import("../../agents/slack/emoji");
    const custom = await customEmojiMap(grantToken);
    const emojify = (t: string) => emojifySlackText(t, custom);
    const messages: ScheduledMessage[] = [];
    for (const m of data.scheduled_messages || []) {
      if (typeof m?.id !== "string" || typeof m?.channel_id !== "string")
        continue;
      const message: ScheduledMessage = {
        id: m.id,
        channelId: m.channel_id,
        postAt: Number(m.post_at) || 0,
        text: await renderSlackText(String(m.text || ""), emojify),
      };
      if (typeof m.thread_ts === "string" && m.thread_ts)
        message.threadTs = m.thread_ts;
      messages.push(message);
    }
    messages.sort((a, b) => a.postAt - b.postAt);
    return Response.json({ messages });
  }

  // Schedule a message in a conversation as the person.
  const scheduleMatch = path.match(
    /^\/api\/slack\/channels\/([^/]+)\/schedule$/,
  );
  if (scheduleMatch && req.method === "POST") {
    const channelId = decodeURIComponent(scheduleMatch[1]!);
    const { ScheduleMessageBody } =
      await import("../../shared/slack-scheduled");
    const parsed = ScheduleMessageBody.safeParse(
      await req.json().catch(() => null),
    );
    if (!parsed.success)
      return Response.json(
        { error: "text and postAt required" },
        { status: 400 },
      );
    const body = parsed.data;
    if (body.postAt * 1000 < Date.now() + 30_000)
      return Response.json(
        { error: "Pick a time in the future" },
        { status: 400 },
      );
    if (process.env.OPENSESSION_DEMO === "1") {
      demoScheduled.push({
        id: `QDEMO${String(demoScheduled.length + 10).padStart(4, "0")}`,
        channelId,
        postAt: body.postAt,
        text: body.text,
        ...(body.thread_ts ? { threadTs: body.thread_ts } : {}),
      });
      return Response.json({ ok: true });
    }
    const caller = callerOf(ctx);
    if (!caller)
      return Response.json({ error: "Sign in first" }, { status: 401 });
    const { mcpUserGrantToken } = await import("../mcp-oauth");
    const grantToken = mcpUserGrantToken("slack", caller);
    if (!grantToken)
      return Response.json(
        { error: "Connect your Slack account in Settings, Connections" },
        { status: 403 },
      );
    const { slackApiCall } = await import("../../agents/slack/slack-api");
    const res = await slackApiCall(
      "chat.scheduleMessage",
      body.thread_ts
        ? {
            channel: channelId,
            text: body.text,
            post_at: body.postAt,
            thread_ts: body.thread_ts,
          }
        : { channel: channelId, text: body.text, post_at: body.postAt },
      grantToken,
    ).catch(() => null);
    if (!res?.ok)
      return Response.json(
        { error: scheduleError(res?.error) },
        { status: res?.error === "missing_scope" ? 403 : 502 },
      );
    return Response.json({ ok: true });
  }

  // Search across Slack as the caller (agents/slack/search.ts).
  if (path === "/api/slack/search" && req.method === "GET") {
    const query = (url.searchParams.get("q") || "").trim().slice(0, 500);
    if (!query) return Response.json({ error: "q required" }, { status: 400 });
    const page = Math.max(
      1,
      parseInt(url.searchParams.get("page") || "1", 10) || 1,
    );
    const sort =
      url.searchParams.get("sort") === "timestamp" ? "timestamp" : "score";
    if (process.env.OPENSESSION_DEMO === "1")
      return Response.json(demoSearch(query, sort));
    const caller = callerOf(ctx);
    if (!caller)
      return Response.json({ error: "Sign in first" }, { status: 401 });
    const { mcpUserGrantToken } = await import("../mcp-oauth");
    const grantToken = mcpUserGrantToken("slack", caller);
    if (!grantToken)
      return Response.json(
        { error: "Connect your Slack account in Settings, Connections" },
        { status: 403 },
      );
    try {
      const { searchSlack } = await import("../../agents/slack/search");
      const found = await searchSlack(caller, grantToken, query, {
        page,
        sort,
      });
      return Response.json({
        results: await searchResultViews(caller, grantToken, found),
        total: found.total,
        page: found.page,
        pages: found.pages,
      });
    } catch (e: any) {
      return Response.json(
        {
          error:
            e?.message === "missing_scope"
              ? "Reconnect Slack in Settings, Connections to search from here"
              : e?.message === "ratelimited"
                ? "Slack asked to slow down. Try again in a minute."
                : "Couldn't search Slack",
        },
        { status: e?.message === "missing_scope" ? 403 : 502 },
      );
    }
  }

  // Search's Files tab: Slack's search.files as the person.
  if (path === "/api/slack/search/files" && req.method === "GET") {
    const query = (url.searchParams.get("q") || "").trim().slice(0, 500);
    if (!query) return Response.json({ error: "q required" }, { status: 400 });
    const page = Math.max(
      1,
      parseInt(url.searchParams.get("page") || "1", 10) || 1,
    );
    const sort =
      url.searchParams.get("sort") === "timestamp" ? "timestamp" : "score";
    if (process.env.OPENSESSION_DEMO === "1")
      return Response.json(demoFileSearch(query, sort));
    const caller = callerOf(ctx);
    if (!caller)
      return Response.json({ error: "Sign in first" }, { status: 401 });
    const { mcpUserGrantToken } = await import("../mcp-oauth");
    const grantToken = mcpUserGrantToken("slack", caller);
    if (!grantToken)
      return Response.json(
        { error: "Connect your Slack account in Settings, Connections" },
        { status: 403 },
      );
    try {
      const { searchSlackFiles } = await import("../../agents/slack/search");
      return Response.json(
        await searchSlackFiles(caller, grantToken, query, { page, sort }),
      );
    } catch (e: any) {
      return Response.json(
        {
          error:
            e?.message === "missing_scope"
              ? "Reconnect Slack in Settings, Connections to search files"
              : e?.message === "ratelimited"
                ? "Slack asked to slow down. Try again in a minute."
                : "Couldn't search files",
        },
        { status: e?.message === "missing_scope" ? 403 : 502 },
      );
    }
  }

  // Activity: the newest messages that mention the caller, by others.
  if (path === "/api/slack/activity" && req.method === "GET") {
    if (process.env.OPENSESSION_DEMO === "1")
      return Response.json({ items: demoActivity() });
    const caller = callerOf(ctx);
    if (!caller)
      return Response.json({ error: "Sign in first" }, { status: 401 });
    const { mcpUserGrantToken } = await import("../mcp-oauth");
    const grantToken = mcpUserGrantToken("slack", caller);
    if (!grantToken)
      return Response.json(
        { error: "Connect your Slack account in Settings, Connections" },
        { status: 403 },
      );
    try {
      const { slackSelfId } = await import("../../agents/slack/conversations");
      const { searchSlack } = await import("../../agents/slack/search");
      const self = await slackSelfId(caller, grantToken);
      if (!self) throw new Error("Slack did not say who you are");
      const found = await searchSlack(caller, grantToken, mentionsQuery(self), {
        sort: "timestamp",
      });
      return Response.json({
        items: await searchResultViews(caller, grantToken, found),
      });
    } catch (e: any) {
      return Response.json(
        {
          error:
            e?.message === "missing_scope"
              ? "Reconnect Slack in Settings, Connections to see your mentions"
              : "Couldn't load your mentions",
        },
        { status: e?.message === "missing_scope" ? 403 : 502 },
      );
    }
  }

  // The workspace's own emoji, for the picker. Read with your grant
  // (emoji:read), else the workspace app's token; none on failure.
  if (path === "/api/slack/emoji" && req.method === "GET") {
    if (process.env.OPENSESSION_DEMO === "1")
      return Response.json({ emoji: DEMO_CUSTOM_EMOJI });
    const caller = callerOf(ctx);
    if (!caller)
      return Response.json({ error: "Sign in first" }, { status: 401 });
    const { mcpUserGrantToken } = await import("../mcp-oauth");
    const grantToken = mcpUserGrantToken("slack", caller);
    const { customEmojiMap } = await import("../../agents/slack/emoji");
    const map = await customEmojiMap(grantToken ?? undefined).catch(
      () => new Map<string, string>(),
    );
    return Response.json({
      emoji: [...map]
        .map(([name, url]) => ({ name, url }))
        .sort((a, b) => a.name.localeCompare(b.name)),
    });
  }

  // You: your card, status and whether you set yourself away.
  if (path === "/api/slack/me" && req.method === "GET") {
    if (process.env.OPENSESSION_DEMO === "1") {
      if (
        demoSelf.statusExpiresAt &&
        demoSelf.statusExpiresAt * 1000 < Date.now()
      )
        Object.assign(demoSelf, {
          statusText: "",
          statusEmoji: "",
          statusCode: "",
          statusExpiresAt: 0,
        });
      return Response.json({
        person: demoPerson("UDEMOYOU"),
        away: demoSelf.away,
        statusCode: demoSelf.statusCode,
        statusExpiresAt: demoSelf.statusExpiresAt,
        pausedUntil: Math.floor(Date.now() / 1000) + demoSelf.pausedFor,
      });
    }
    const caller = callerOf(ctx);
    if (!caller)
      return Response.json({ error: "Sign in first" }, { status: 401 });
    const { mcpUserGrantToken } = await import("../mcp-oauth");
    const grantToken = mcpUserGrantToken("slack", caller);
    if (!grantToken)
      return Response.json(
        { error: "Connect your Slack account in Settings, Connections" },
        { status: 403 },
      );
    const { slackSelfId } = await import("../../agents/slack/conversations");
    const selfId = await slackSelfId(caller, grantToken);
    if (!selfId)
      return Response.json({ error: "Couldn't reach Slack" }, { status: 502 });
    const { slackPerson } = await import("../../agents/slack/people");
    const { slackApiGet } = await import("../../agents/slack/slack-api");
    const { dndPausedUntil } = await import("../../shared/slack-status");
    const [person, presence, profile, dnd] = await Promise.all([
      slackPerson(caller, grantToken, selfId).catch(() => null),
      slackApiGet("users.getPresence", {}, grantToken).catch(() => null),
      slackApiGet("users.profile.get", {}, grantToken).catch(() => null),
      slackApiGet("dnd.info", {}, grantToken).catch(() => null),
    ]);
    if (!person)
      return Response.json({ error: "Couldn't reach Slack" }, { status: 502 });
    const raw = profile?.ok ? profile.profile : undefined;
    return Response.json({
      person,
      away: presence?.manual_away === true,
      statusCode: typeof raw?.status_emoji === "string" ? raw.status_emoji : "",
      statusExpiresAt: Number(raw?.status_expiration) || 0,
      pausedUntil: dndPausedUntil(dnd, Math.floor(Date.now() / 1000)),
    });
  }

  // Set your Slack status, or clear it.
  if (path === "/api/slack/me/status" && req.method === "POST") {
    const { StatusBody, statusError } =
      await import("../../shared/slack-status");
    const parsed = StatusBody.safeParse(await req.json().catch(() => null));
    if (!parsed.success)
      return Response.json({ error: "Status not understood" }, { status: 400 });
    const { text, emoji, expiresAt } = parsed.data;
    const clearing = !text && !emoji;
    if (process.env.OPENSESSION_DEMO === "1") {
      const { standardEmoji } = await import("../../agents/slack/emoji");
      const code = emoji || (text ? ":speech_balloon:" : "");
      Object.assign(demoSelf, {
        statusText: text,
        statusEmoji: code ? (standardEmoji(code.slice(1, -1)) ?? "") : "",
        statusCode: code,
        statusExpiresAt: clearing ? 0 : expiresAt,
      });
      return Response.json({ ok: true });
    }
    const caller = callerOf(ctx);
    if (!caller)
      return Response.json({ error: "Sign in first" }, { status: 401 });
    const { mcpUserGrantToken } = await import("../mcp-oauth");
    const grantToken = mcpUserGrantToken("slack", caller);
    if (!grantToken)
      return Response.json(
        { error: "Connect your Slack account in Settings, Connections" },
        { status: 403 },
      );
    const { slackApiCall } = await import("../../agents/slack/slack-api");
    const res = await slackApiCall(
      "users.profile.set",
      {
        profile: {
          status_text: text,
          status_emoji: emoji,
          status_expiration: clearing ? 0 : expiresAt,
        },
      },
      grantToken,
    ).catch(() => null);
    if (!res?.ok)
      return Response.json(
        { error: statusError(res?.error) },
        { status: res?.error === "missing_scope" ? 403 : 502 },
      );
    const { slackSelfId } = await import("../../agents/slack/conversations");
    const selfId = await slackSelfId(caller, grantToken);
    if (selfId) {
      const { forgetPerson } = await import("../../agents/slack/people");
      forgetPerson(caller, selfId);
    }
    return Response.json({ ok: true });
  }

  // Set yourself away, or back to active.
  if (path === "/api/slack/me/presence" && req.method === "POST") {
    const { PresenceBody, statusError } =
      await import("../../shared/slack-status");
    const parsed = PresenceBody.safeParse(await req.json().catch(() => null));
    if (!parsed.success)
      return Response.json({ error: "away required" }, { status: 400 });
    const { away } = parsed.data;
    if (process.env.OPENSESSION_DEMO === "1") {
      demoSelf.away = away;
      return Response.json({ ok: true });
    }
    const caller = callerOf(ctx);
    if (!caller)
      return Response.json({ error: "Sign in first" }, { status: 401 });
    const { mcpUserGrantToken } = await import("../mcp-oauth");
    const grantToken = mcpUserGrantToken("slack", caller);
    if (!grantToken)
      return Response.json(
        { error: "Connect your Slack account in Settings, Connections" },
        { status: 403 },
      );
    const { slackApiCall } = await import("../../agents/slack/slack-api");
    const res = await slackApiCall(
      "users.setPresence",
      { presence: away ? "away" : "auto" },
      grantToken,
    ).catch(() => null);
    if (!res?.ok)
      return Response.json(
        { error: statusError(res?.error) },
        { status: res?.error === "missing_scope" ? 403 : 502 },
      );
    const { slackSelfId } = await import("../../agents/slack/conversations");
    const selfId = await slackSelfId(caller, grantToken);
    if (selfId) {
      const { forgetPerson } = await import("../../agents/slack/people");
      forgetPerson(caller, selfId);
    }
    return Response.json({ ok: true });
  }

  // The sidebar's direct messages: who is around, and their status emoji.
  if (path === "/api/slack/people" && req.method === "GET") {
    const { parseStatusIds, statusOf } =
      await import("../../shared/slack-person");
    const ids = parseStatusIds(url.searchParams.get("ids"));
    if (process.env.OPENSESSION_DEMO === "1")
      return Response.json({
        people: ids.flatMap((id) => {
          const person = demoPerson(id);
          return person ? [statusOf(person)] : [];
        }),
      });
    const caller = callerOf(ctx);
    if (!caller)
      return Response.json({ error: "Sign in first" }, { status: 401 });
    const { mcpUserGrantToken } = await import("../mcp-oauth");
    const grantToken = mcpUserGrantToken("slack", caller);
    if (!grantToken) return Response.json({ people: [] });
    const { slackPeopleStatus } = await import("../../agents/slack/people");
    return Response.json({
      people: await slackPeopleStatus(caller, grantToken, ids),
    });
  }

  // A person's profile card: who they are, their local time and status.
  const personMatch = path.match(
    /^\/api\/slack\/people\/(U[A-Z0-9]+|W[A-Z0-9]+)$/,
  );
  if (personMatch && req.method === "GET") {
    const userId = personMatch[1]!;
    if (process.env.OPENSESSION_DEMO === "1") {
      const person = demoPerson(userId);
      return person
        ? Response.json(person)
        : Response.json({ error: "user_not_found" }, { status: 404 });
    }
    const caller = callerOf(ctx);
    if (!caller)
      return Response.json({ error: "Sign in first" }, { status: 401 });
    const { mcpUserGrantToken } = await import("../mcp-oauth");
    const grantToken = mcpUserGrantToken("slack", caller);
    if (!grantToken)
      return Response.json(
        { error: "Connect your Slack account in Settings, Connections" },
        { status: 403 },
      );
    try {
      const { slackPerson } = await import("../../agents/slack/people");
      return Response.json(await slackPerson(caller, grantToken, userId));
    } catch (e: any) {
      return Response.json(
        {
          error:
            e?.message === "user_not_found"
              ? "Slack doesn't know this person"
              : "Couldn't load this profile",
        },
        { status: e?.message === "user_not_found" ? 404 : 502 },
      );
    }
  }

  // A channel's details: topic, description and members.
  const detailsMatch = path.match(/^\/api\/slack\/channels\/([^/]+)\/details$/);
  if (detailsMatch && req.method === "GET") {
    const channelId = decodeURIComponent(detailsMatch[1]!);
    if (process.env.OPENSESSION_DEMO === "1") {
      const details = demoDetails(channelId);
      return details
        ? Response.json(details)
        : Response.json({ error: "channel_not_found" }, { status: 404 });
    }
    const caller = callerOf(ctx);
    if (!caller)
      return Response.json({ error: "Sign in first" }, { status: 401 });
    const { mcpUserGrantToken } = await import("../mcp-oauth");
    const grantToken = mcpUserGrantToken("slack", caller);
    if (!grantToken)
      return Response.json(
        { error: "Connect your Slack account in Settings, Connections" },
        { status: 403 },
      );
    try {
      const { slackChannelDetails } =
        await import("../../agents/slack/channel-details");
      const { slackSelfId } = await import("../../agents/slack/conversations");
      const self = await slackSelfId(caller, grantToken).catch(() => undefined);
      return Response.json(
        await slackChannelDetails(
          caller,
          grantToken,
          channelId,
          self ?? undefined,
        ),
      );
    } catch (e: any) {
      return Response.json(
        { error: "Couldn't load this channel's details" },
        { status: e?.message === "channel_not_found" ? 404 : 502 },
      );
    }
  }

  // A channel's bookmarks and pinned messages.
  const pinsMatch = path.match(/^\/api\/slack\/channels\/([^/]+)\/pins$/);
  if (pinsMatch && req.method === "GET") {
    const channelId = decodeURIComponent(pinsMatch[1]!);
    if (process.env.OPENSESSION_DEMO === "1")
      return Response.json(demoPins(channelId));
    const caller = callerOf(ctx);
    if (!caller)
      return Response.json({ error: "Sign in first" }, { status: 401 });
    const { mcpUserGrantToken } = await import("../mcp-oauth");
    const grantToken = mcpUserGrantToken("slack", caller);
    if (!grantToken)
      return Response.json(
        { error: "Connect your Slack account in Settings, Connections" },
        { status: 403 },
      );
    const { slackChannelPins } =
      await import("../../agents/slack/channel-pins");
    return Response.json(
      await slackChannelPins(caller, grantToken, channelId).catch(() => ({
        bookmarks: [],
        pins: [],
        reconnect: false,
        error: "Couldn't load pins",
      })),
    );
  }

  // Set a channel's topic or description as the person.
  const textMatch = path.match(/^\/api\/slack\/channels\/([^/]+)\/text$/);
  if (textMatch && req.method === "POST") {
    const channelId = decodeURIComponent(textMatch[1]!);
    const { ChannelTextBody } =
      await import("../../shared/slack-channel-details");
    const parsed = ChannelTextBody.safeParse(
      await req.json().catch(() => null),
    );
    if (!parsed.success)
      return Response.json(
        { error: "Keep it under 250 characters" },
        { status: 400 },
      );
    const { field, value } = parsed.data;
    if (process.env.OPENSESSION_DEMO === "1") {
      if (!demoBrowse().some((c) => c.id === channelId))
        return Response.json({ error: "channel_not_found" }, { status: 404 });
      demoText.set(`${channelId}:${field}`, value.trim());
      return Response.json({ ok: true });
    }
    const caller = callerOf(ctx);
    if (!caller)
      return Response.json({ error: "Sign in first" }, { status: 401 });
    const { mcpUserGrantToken } = await import("../mcp-oauth");
    const grantToken = mcpUserGrantToken("slack", caller);
    if (!grantToken)
      return Response.json(
        { error: "Connect your Slack account in Settings, Connections" },
        { status: 403 },
      );
    const { slackApiCall } = await import("../../agents/slack/slack-api");
    const res = await slackApiCall(
      field === "topic" ? "conversations.setTopic" : "conversations.setPurpose",
      field === "topic"
        ? { channel: channelId, topic: value.trim() }
        : { channel: channelId, purpose: value.trim() },
      grantToken,
    ).catch(() => null);
    if (!res?.ok)
      return Response.json(
        { error: channelTextError(field, res?.error) },
        { status: res?.error === "missing_scope" ? 403 : 502 },
      );
    const { forgetChannelDetails } =
      await import("../../agents/slack/channel-details");
    forgetChannelDetails(caller, channelId);
    return Response.json({ ok: true });
  }

  // Start a direct or group message with people, or find the one you have.
  if (path === "/api/slack/conversations/open" && req.method === "POST") {
    const parsed = OpenConversationBody.safeParse(
      await req.json().catch(() => null),
    );
    if (!parsed.success)
      return Response.json(
        { error: "Pick one to eight people" },
        { status: 400 },
      );
    const users = [...new Set(parsed.data.users)];
    if (process.env.OPENSESSION_DEMO === "1")
      return Response.json({ id: await demoOpen(users) });
    const caller = callerOf(ctx);
    if (!caller)
      return Response.json({ error: "Sign in first" }, { status: 401 });
    const { mcpUserGrantToken } = await import("../mcp-oauth");
    const grantToken = mcpUserGrantToken("slack", caller);
    if (!grantToken)
      return Response.json(
        { error: "Connect your Slack account in Settings, Connections" },
        { status: 403 },
      );
    const { slackApiCall } = await import("../../agents/slack/slack-api");
    const res = await slackApiCall(
      "conversations.open",
      { users: users.join(","), return_im: true },
      grantToken,
    ).catch(() => null);
    const id = res?.channel?.id;
    if (!res?.ok || typeof id !== "string")
      return Response.json(
        { error: openConversationError(res?.error) },
        { status: res?.error === "missing_scope" ? 403 : 502 },
      );
    const { forgetConversationList } =
      await import("../../agents/slack/conversations");
    forgetConversationList(caller);
    return Response.json({ id });
  }

  // Browse channels: every public channel, to find and join one.
  if (path === "/api/slack/browse" && req.method === "GET") {
    if (process.env.OPENSESSION_DEMO === "1")
      return Response.json({ channels: demoBrowse() });
    const caller = callerOf(ctx);
    if (!caller)
      return Response.json({ error: "Sign in first" }, { status: 401 });
    const { mcpUserGrantToken } = await import("../mcp-oauth");
    const grantToken = mcpUserGrantToken("slack", caller);
    if (!grantToken)
      return Response.json(
        { error: "Connect your Slack account in Settings, Connections" },
        { status: 403 },
      );
    try {
      const { browseChannels } =
        await import("../../agents/slack/browse-channels");
      return Response.json({
        channels: await browseChannels(caller, grantToken),
      });
    } catch (e: any) {
      return Response.json(
        {
          error:
            e?.message === "missing_scope"
              ? "Reconnect Slack in Settings, Connections to browse channels"
              : "Couldn't load the channel list",
        },
        { status: e?.message === "missing_scope" ? 403 : 502 },
      );
    }
  }

  // Join or leave a channel as the person.
  const membershipMatch = path.match(
    /^\/api\/slack\/channels\/([^/]+)\/membership$/,
  );
  if (membershipMatch && req.method === "POST") {
    const channelId = decodeURIComponent(membershipMatch[1]!);
    const parsed = MembershipBody.safeParse(await req.json().catch(() => null));
    if (!parsed.success)
      return Response.json({ error: "join required" }, { status: 400 });
    const { join } = parsed.data;
    if (process.env.OPENSESSION_DEMO === "1") {
      if (!demoBrowse().some((c) => c.id === channelId))
        return Response.json({ error: "channel_not_found" }, { status: 404 });
      demoMembership.set(channelId, join);
      return Response.json({ ok: true });
    }
    const caller = callerOf(ctx);
    if (!caller)
      return Response.json({ error: "Sign in first" }, { status: 401 });
    const { mcpUserGrantToken } = await import("../mcp-oauth");
    const grantToken = mcpUserGrantToken("slack", caller);
    if (!grantToken)
      return Response.json(
        { error: "Connect your Slack account in Settings, Connections" },
        { status: 403 },
      );
    const { slackApiCall } = await import("../../agents/slack/slack-api");
    const res = await slackApiCall(
      join ? "conversations.join" : "conversations.leave",
      { channel: channelId },
      grantToken,
    ).catch(() => null);
    if (!res?.ok)
      return Response.json(
        { error: membershipError(join, res?.error) },
        { status: res?.error === "missing_scope" ? 403 : 502 },
      );
    const { markBrowseMembership } =
      await import("../../agents/slack/browse-channels");
    const { forgetConversationList } =
      await import("../../agents/slack/conversations");
    const { forgetSlackChannelsForUser } =
      await import("../../agents/slack/channel-directory");
    markBrowseMembership(caller, channelId, join);
    forgetConversationList(caller);
    forgetSlackChannelsForUser(caller);
    return Response.json({ ok: true });
  }

  // Forward a message to another conversation as the person: their note
  // and the message's link, which Slack shows as the original.
  const forwardMatch = path.match(/^\/api\/slack\/channels\/([^/]+)\/forward$/);
  if (forwardMatch && req.method === "POST") {
    const target = decodeURIComponent(forwardMatch[1]!);
    const { ForwardBody, forwardText } =
      await import("../../shared/slack-share");
    const parsed = ForwardBody.safeParse(await req.json().catch(() => null));
    if (!parsed.success)
      return Response.json({ error: "from and ts required" }, { status: 400 });
    const { from, ts, comment } = parsed.data;
    if (process.env.OPENSESSION_DEMO === "1") {
      const original = demoHistory(from).find((m) => m.ts === ts);
      if (!original)
        return Response.json({ error: "message_not_found" }, { status: 404 });
      const now = Date.now();
      demoHistory(target).push({
        ts: `${Math.floor(now / 1000)}.${String(now % 1000).padStart(6, "0")}`,
        text: forwardText(
          comment,
          `https://example.slack.com/archives/${from}/p${ts.replace(".", "")}`,
        ),
        source: comment,
        mine: true,
        userId: "UDEMOYOU",
        userName: "You",
        isBot: false,
        replyCount: 0,
        reactions: [],
        attachments: [
          {
            author: { name: original.userName },
            text: original.text,
            footer: "Forwarded message",
          },
        ],
      });
      return Response.json({ ok: true });
    }
    const caller = callerOf(ctx);
    if (!caller)
      return Response.json({ error: "Sign in first" }, { status: 401 });
    const { mcpUserGrantToken } = await import("../mcp-oauth");
    const grantToken = mcpUserGrantToken("slack", caller);
    if (!grantToken)
      return Response.json(
        { error: "Connect your Slack account in Settings, Connections" },
        { status: 403 },
      );
    const { slackApiCall, slackApiGet } =
      await import("../../agents/slack/slack-api");
    const link = await slackApiGet(
      "chat.getPermalink",
      { channel: from, message_ts: ts },
      grantToken,
    ).catch(() => null);
    if (!link?.ok || typeof link.permalink !== "string")
      return Response.json(
        { error: "Couldn't find that message to forward" },
        { status: 502 },
      );
    const res = await slackApiCall(
      "chat.postMessage",
      {
        channel: target,
        text: forwardText(comment, link.permalink),
        unfurl_links: true,
      },
      grantToken,
    ).catch(() => null);
    if (!res?.ok)
      return Response.json(
        {
          error:
            res?.error === "not_in_channel"
              ? "Join that channel to forward there"
              : "Couldn't forward the message",
        },
        { status: 502 },
      );
    return Response.json({ ok: true });
  }

  // Create a channel as the person, public or private.
  if (path === "/api/slack/channels" && req.method === "POST") {
    const { CreateChannelBody, slackChannelName, channelNameProblem } =
      await import("../../shared/slack-share");
    const parsed = CreateChannelBody.safeParse(
      await req.json().catch(() => null),
    );
    const name = parsed.success ? slackChannelName(parsed.data.name) : "";
    const problem = channelNameProblem(name);
    if (!parsed.success || problem)
      return Response.json(
        { error: problem ?? "Give it a name" },
        { status: 400 },
      );
    if (process.env.OPENSESSION_DEMO === "1") {
      if (
        demoBrowse().some((c) => c.name === name) ||
        demoCreated.some((c) => c.name === name)
      )
        return Response.json({ error: "That name is taken" }, { status: 409 });
      const id = `CDEMO${String(demoCreated.length + 20).padStart(4, "0")}`;
      demoCreated.push({ id, name, private: parsed.data.private });
      return Response.json({ id, name });
    }
    const caller = callerOf(ctx);
    if (!caller)
      return Response.json({ error: "Sign in first" }, { status: 401 });
    const { mcpUserGrantToken } = await import("../mcp-oauth");
    const grantToken = mcpUserGrantToken("slack", caller);
    if (!grantToken)
      return Response.json(
        { error: "Connect your Slack account in Settings, Connections" },
        { status: 403 },
      );
    const { slackApiCall } = await import("../../agents/slack/slack-api");
    const res = await slackApiCall(
      "conversations.create",
      { name, is_private: parsed.data.private },
      grantToken,
    ).catch(() => null);
    const id = res?.channel?.id;
    if (!res?.ok || typeof id !== "string")
      return Response.json(
        { error: createChannelError(res?.error) },
        {
          status:
            res?.error === "name_taken"
              ? 409
              : res?.error === "missing_scope"
                ? 403
                : 502,
        },
      );
    const { forgetConversationList } =
      await import("../../agents/slack/conversations");
    forgetConversationList(caller);
    return Response.json({ id, name });
  }

  // A message's link in Slack, for Copy link and Open in Slack.
  const linkMatch = path.match(/^\/api\/slack\/channels\/([^/]+)\/permalink$/);
  if (linkMatch && req.method === "GET") {
    const channelId = decodeURIComponent(linkMatch[1]!);
    const ts = url.searchParams.get("ts") || "";
    // No ts: the conversation's own link.
    if (ts && !/^\d+\.\d+$/.test(ts))
      return Response.json({ error: "bad ts" }, { status: 400 });
    if (process.env.OPENSESSION_DEMO === "1")
      return Response.json({
        url: `https://example.slack.com/archives/${channelId}${ts ? `/p${ts.replace(".", "")}` : ""}`,
      });
    const caller = callerOf(ctx);
    const { mcpUserGrantToken } = await import("../mcp-oauth");
    const grantToken = caller ? mcpUserGrantToken("slack", caller) : undefined;
    if (!ts) {
      const { slackConversationLink } =
        await import("../../agents/slack/conversations");
      const link =
        caller && grantToken
          ? await slackConversationLink(caller, grantToken, channelId)
          : undefined;
      return link
        ? Response.json({ url: link })
        : Response.json({ error: "Couldn't reach Slack" }, { status: 502 });
    }
    const { slackApiGet } = await import("../../agents/slack/slack-api");
    const res = await slackApiGet(
      "chat.getPermalink",
      { channel: channelId, message_ts: ts },
      grantToken,
    ).catch(() => null);
    if (!res?.ok || typeof res.permalink !== "string")
      return Response.json(
        { error: res?.error || "permalink failed" },
        { status: 502 },
      );
    return Response.json({ url: res.permalink });
  }

  // A conversation's header: name, kind, topic and member count.
  const infoMatch = path.match(/^\/api\/slack\/channels\/([^/]+)$/);
  if (infoMatch && req.method === "GET") {
    const channelId = decodeURIComponent(infoMatch[1]!);
    if (process.env.OPENSESSION_DEMO === "1") {
      const demo = demoConversations().conversations.find(
        (c) => c.id === channelId,
      );
      if (demoCreated.some((c) => c.id === channelId) && demo)
        return Response.json({
          ...demo,
          topic: "",
          memberCount: 1,
          isMember: true,
        });
      if (demo && demo.kind !== "channel")
        return Response.json({ ...demo, topic: "", memberCount: 8 });
      const channel = demoBrowse().find((c) => c.id === channelId);
      return channel
        ? Response.json({
            id: channel.id,
            name: channel.name,
            kind: "channel",
            topic:
              demoText.get(`${channel.id}:topic`) ||
              demoText.get(`${channel.id}:purpose`) ||
              channel.purpose,
            memberCount: channel.memberCount,
            isMember: channel.member,
          })
        : Response.json({ error: "channel_not_found" }, { status: 404 });
    }
    const caller = callerOf(ctx);
    const { mcpUserGrantToken } = await import("../mcp-oauth");
    const grantToken = caller ? mcpUserGrantToken("slack", caller) : undefined;
    const { slackApiGet, resolveSlackUser } =
      await import("../../agents/slack/slack-api");
    const { conversationKind, groupMessageView } =
      await import("../../agents/slack/conversations");
    const info = await slackApiGet(
      "conversations.info",
      { channel: channelId, include_num_members: true },
      grantToken,
    ).catch(() => null);
    if (!info?.ok)
      return Response.json(
        { error: info?.error || "channel_not_found" },
        { status: info?.error === "channel_not_found" ? 404 : 502 },
      );
    const channel = info.channel || {};
    const kind = conversationKind(channel);
    const user =
      kind === "dm" && typeof channel.user === "string"
        ? await resolveSlackUser(channel.user).catch(() => undefined)
        : undefined;
    const group =
      kind === "group" && caller && grantToken
        ? await groupMessageView(
            channelId,
            String(channel.name || ""),
            caller,
            grantToken,
          )
        : undefined;
    return Response.json({
      id: channelId,
      kind,
      name:
        kind === "dm"
          ? user?.name || "Direct message"
          : group
            ? group.name
            : String(channel.name || channelId),
      ...(user?.avatarUrl ? { avatarUrl: user.avatarUrl } : {}),
      ...(group?.members ? { members: group.members } : {}),
      topic: String(channel.topic?.value || channel.purpose?.value || ""),
      ...(typeof channel.num_members === "number"
        ? { memberCount: channel.num_members }
        : {}),
      ...((kind === "channel" || kind === "private") &&
      typeof channel.is_member === "boolean"
        ? { isMember: channel.is_member }
        : {}),
    });
  }

  // Viewing the pane marks the channel read (as Slack itself does) — moves
  // the caller's OWN read cursor via their grant, so the sidebar unread dot
  // clears. No grant → no-op (the bot has no per-user cursor to move).
  const readMatch = path.match(/^\/api\/slack\/channels\/([^/]+)\/read$/);
  if (
    readMatch &&
    req.method === "POST" &&
    process.env.OPENSESSION_DEMO === "1"
  ) {
    const body = (await req.json().catch(() => null)) as { ts?: string } | null;
    if (body?.ts) demoReads.set(decodeURIComponent(readMatch[1]!), body.ts);
    return Response.json({ ok: !!body?.ts });
  }
  if (readMatch && req.method === "POST") {
    const caller = ctx.authUser?.login || ctx.authUser?.name || undefined;
    const { mcpUserGrantToken } = await import("../mcp-oauth");
    const grantToken = caller ? mcpUserGrantToken("slack", caller) : undefined;
    if (!grantToken) return Response.json({ ok: false });
    const body = (await req.json().catch(() => null)) as {
      ts?: string;
    } | null;
    if (!body?.ts)
      return Response.json({ error: "ts required" }, { status: 400 });
    try {
      const { slackApiCall } = await import("../../agents/slack/slack-api");
      const res = await slackApiCall(
        "conversations.mark",
        { channel: decodeURIComponent(readMatch[1]), ts: body.ts },
        grantToken,
      );
      if (res?.ok) {
        const { invalidateFeedCache } = await import("../feeds");
        invalidateFeedCache("slack");
        const { markConversationRead } =
          await import("../../agents/slack/conversations");
        markConversationRead(
          caller!,
          decodeURIComponent(readMatch[1]),
          body.ts,
        );
      }
      return Response.json({ ok: !!res?.ok });
    } catch {
      return Response.json({ ok: false });
    }
  }

  const demoArtMatch = path.match(/^\/api\/slack\/demo-art\/([a-z]+\.svg)$/);
  if (demoArtMatch && process.env.OPENSESSION_DEMO === "1")
    return (
      demoArt(demoArtMatch[1]!) ?? new Response("Not found", { status: 404 })
    );

  // The demo instance keeps uploaded files in memory and serves them here.
  const demoFileMatch = path.match(/^\/api\/slack\/demo-files\/(FDEMO\d+)$/);
  if (demoFileMatch && process.env.OPENSESSION_DEMO === "1") {
    const file = demoFiles.get(demoFileMatch[1]!);
    if (!file) return new Response("Not found", { status: 404 });
    // Byte ranges, as Slack serves a video, so the demo player can seek.
    const size = file.bytes.byteLength;
    const range = /^bytes=(\d*)-(\d*)$/.exec(req.headers.get("range") || "");
    if (range && (range[1] || range[2])) {
      const start = range[1] ? Number(range[1]) : size - Number(range[2]);
      const end = range[1] && range[2] ? Number(range[2]) : size - 1;
      if (start >= size || start > end)
        return new Response(null, {
          status: 416,
          headers: { "Content-Range": `bytes */${size}` },
        });
      return new Response(
        file.bytes.slice(start, Math.min(end, size - 1) + 1),
        {
          status: 206,
          headers: {
            "Content-Type": file.type,
            "Content-Range": `bytes ${start}-${Math.min(end, size - 1)}/${size}`,
            "Accept-Ranges": "bytes",
          },
        },
      );
    }
    return new Response(file.bytes, {
      headers: { "Content-Type": file.type, "Accept-Ranges": "bytes" },
    });
  }

  // One file from the composer, sent on to Slack's upload URL with the
  // caller's grant. The message that sends it shares it (files in the POST
  // below), as Slack's own client does.
  const uploadMatch = path.match(/^\/api\/slack\/channels\/([^/]+)\/uploads$/);
  if (uploadMatch && req.method === "POST") {
    const name = uploadFileName(req.headers.get("x-file-name"));
    if (!name)
      return Response.json({ error: "x-file-name required" }, { status: 400 });
    const { MAX_SLACK_UPLOAD_BYTES } =
      await import("../../agents/slack/slack-api");
    if (Number(req.headers.get("content-length") || 0) > MAX_SLACK_UPLOAD_BYTES)
      return Response.json(
        { error: `${name} is too large (20 MB max)` },
        { status: 413 },
      );
    const bytes = new Uint8Array(await req.arrayBuffer());
    if (!bytes.byteLength || bytes.byteLength > MAX_SLACK_UPLOAD_BYTES)
      return Response.json(
        {
          error: bytes.byteLength
            ? `${name} is too large (20 MB max)`
            : `${name} is empty`,
        },
        { status: 413 },
      );
    if (process.env.OPENSESSION_DEMO === "1") {
      const id = `FDEMO${demoFiles.size + 1}`;
      demoFiles.set(id, {
        name,
        type: req.headers.get("content-type") || "application/octet-stream",
        bytes,
      });
      return Response.json({ id, title: name });
    }
    const caller = callerOf(ctx);
    const { mcpUserGrantToken } = await import("../mcp-oauth");
    const grantToken = caller ? mcpUserGrantToken("slack", caller) : undefined;
    if (!grantToken)
      return Response.json(
        {
          error:
            "Connect your Slack account in Settings, Connections to upload",
        },
        { status: 403 },
      );
    const { reserveSlackUpload } = await import("../../agents/slack/slack-api");
    try {
      const id = await reserveSlackUpload(name, bytes, undefined, grantToken);
      return Response.json({ id, title: name });
    } catch (e: any) {
      return Response.json(
        {
          error:
            e?.message === "SLACK_RECONNECT_REQUIRED"
              ? "Reconnect Slack in Settings, Connections to upload from here"
              : `Couldn't upload ${name}`,
        },
        { status: e?.message === "SLACK_RECONNECT_REQUIRED" ? 403 : 502 },
      );
    }
  }

  const msgsMatch = path.match(/^\/api\/slack\/channels\/([^/]+)\/messages$/);
  if (!msgsMatch) return undefined;

  const channelId = decodeURIComponent(msgsMatch[1]);
  if (process.env.OPENSESSION_DEMO === "1")
    return demoChannelMessages(req, url, channelId);
  const caller = ctx.authUser?.login || ctx.authUser?.name || undefined;
  const { mcpUserGrantToken } = await import("../mcp-oauth");
  const grantToken = caller ? mcpUserGrantToken("slack", caller) : undefined;

  if (req.method === "GET") {
    // Newest page by default; `before=<ts>` pages older (exclusive), the
    // same shape the transcript's Load-history uses. `thread_ts=<ts>`
    // returns that thread's replies instead (parent excluded, unless
    // `parent=1` asks for it: a session's Slack tab has no channel page to
    // take it from).
    const threadTs = url.searchParams.get("thread_ts") || undefined;
    const withParent = url.searchParams.get("parent") === "1";
    const before = url.searchParams.get("before") || undefined;
    const limit = Math.min(
      Math.max(parseInt(url.searchParams.get("limit") || "40", 10) || 40, 1),
      100,
    );
    try {
      const { slackApiGet } = await import("../../agents/slack/slack-api");
      const { messageConverter } =
        await import("../../agents/slack/message-view");
      const convert = await messageConverter(caller, grantToken);
      const data = await slackApiGet(
        threadTs ? "conversations.replies" : "conversations.history",
        {
          channel: channelId,
          limit,
          ...(threadTs ? { ts: threadTs } : {}),
          ...(before ? { latest: before, inclusive: false } : {}),
        },
        grantToken,
      );
      if (threadTs && !withParent && Array.isArray(data?.messages))
        data.messages = data.messages.filter((m: any) => m.ts !== threadTs);
      if (!data?.ok)
        return Response.json(
          { error: data?.error || "history failed" },
          { status: 502 },
        );
      // history arrives newest-first (reverse to chronological); thread
      // replies arrive oldest-first already.
      const chronological = threadTs
        ? [...(data.messages || [])]
        : [...(data.messages || [])].reverse();
      const out: unknown[] = [];
      for (const m of chronological) {
        const view = await convert(m, { inThread: !!threadTs });
        if (view) out.push(view);
      }
      // Opening the conversation (`read=1` on its first page) also says
      // where the person had read to, for the "New" line.
      const lastRead =
        url.searchParams.get("read") === "1" && grantToken && !threadTs
          ? await slackApiGet(
              "conversations.info",
              { channel: channelId },
              grantToken,
            )
              .then((info) => info?.channel?.last_read)
              .catch(() => undefined)
          : undefined;
      return Response.json({
        messages: out,
        hasMore: !!data.has_more,
        asUser: !!grantToken,
        ...(typeof lastRead === "string" ? { lastRead } : {}),
      });
    } catch (e: any) {
      return Response.json(
        { error: e?.message || "history failed" },
        { status: 502 },
      );
    }
  }

  if (req.method === "POST") {
    const parsed = PostMessageBody.safeParse(
      await req.json().catch(() => null),
    );
    if (!parsed.success)
      return Response.json({ error: "text required" }, { status: 400 });
    const body = parsed.data;
    if (!grantToken)
      return Response.json(
        {
          error:
            "Connect your Slack account in Settings, Connections to post as yourself",
        },
        { status: 403 },
      );
    try {
      const { completeSlackUpload, slackApiCall } =
        await import("../../agents/slack/slack-api");
      // Files go out as one share with the text as its comment, as Slack's
      // client sends them. Slack has no "also send to channel" for a share.
      if (body.files.length) {
        await completeSlackUpload(
          channelId,
          body.files,
          body.text,
          body.thread_ts,
          grantToken,
        );
        return Response.json({ ok: true });
      }
      const res = await slackApiCall(
        "chat.postMessage",
        {
          channel: channelId,
          text: body.text,
          ...(body.thread_ts
            ? { thread_ts: body.thread_ts, reply_broadcast: !!body.broadcast }
            : {}),
        },
        grantToken,
      );
      if (!res?.ok)
        return Response.json(
          { error: res?.error || "post failed" },
          { status: 502 },
        );
      return Response.json({ ok: true, ts: res.ts });
    } catch (e: any) {
      return Response.json(
        { error: e?.message || "post failed" },
        { status: 502 },
      );
    }
  }

  // Edit or delete one of the caller's own messages, as them. Slack itself
  // refuses another person's message (cant_update_message).
  if (req.method === "PATCH" || req.method === "DELETE") {
    const action = req.method === "PATCH" ? "edit" : "delete";
    if (!grantToken)
      return Response.json(
        {
          error: `Connect your Slack account in Settings, Connections to ${action}`,
        },
        { status: 403 },
      );
    const { slackApiCall } = await import("../../agents/slack/slack-api");
    if (action === "delete") {
      const ts = url.searchParams.get("ts") || "";
      if (!SLACK_TS.test(ts))
        return Response.json({ error: "ts required" }, { status: 400 });
      const res = await slackApiCall(
        "chat.delete",
        { channel: channelId, ts },
        grantToken,
      ).catch(() => null);
      if (res?.ok) return Response.json({ ok: true });
      return Response.json(
        { error: messageChangeError(res?.error, "delete") },
        { status: res?.error === "missing_scope" ? 403 : 502 },
      );
    }
    const body = EditMessageBody.safeParse(await req.json().catch(() => null));
    if (!body.success)
      return Response.json({ error: "ts and text required" }, { status: 400 });
    const res = await slackApiCall(
      "chat.update",
      { channel: channelId, ts: body.data.ts, text: body.data.text },
      grantToken,
    ).catch(() => null);
    if (!res?.ok)
      return Response.json(
        { error: messageChangeError(res?.error, "edit") },
        { status: res?.error === "missing_scope" ? 403 : 502 },
      );
    const stored =
      typeof res.message?.text === "string"
        ? res.message.text
        : String(res.text ?? body.data.text);
    return Response.json(await editedView(grantToken, stored));
  }

  return undefined;
}

/** What the web swaps into an edited message: its rendered text and the
 *  source it edits from next time. `stored` is the text as Slack saved it
 *  (chat.update echoes it, entities escaped). */
async function editedView(
  grantToken: string,
  stored: string,
): Promise<{ ok: true; text: string; source: string }> {
  const { customEmojiMap, emojifySlackText } =
    await import("../../agents/slack/emoji");
  const { editableSource, renderSlackText } =
    await import("../../agents/slack/message-view");
  const custom = await customEmojiMap(grantToken);
  return {
    ok: true,
    text: await renderSlackText(stored, (t) => emojifySlackText(t, custom)),
    source: editableSource(stored),
  };
}

/** The demo instance's uploads, by their FDEMO id. */
const demoFiles = new Map<
  string,
  { name: string; type: string; bytes: Uint8Array<ArrayBuffer> }
>();

/** A placeholder screen for the demo's shared images, kept with the
 *  uploads so the same route serves it. */
function demoMockup(step: number, tint: string) {
  const id = `FDEMO90${step}`;
  if (!demoFiles.has(id)) {
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="800" viewBox="0 0 1200 800"><rect width="1200" height="800" fill="#f4f5f7"/><rect x="80" y="80" width="1040" height="640" rx="24" fill="#fff" stroke="#d9dce1"/><rect x="140" y="150" width="${step * 180}" height="16" rx="8" fill="${tint}"/><rect x="140" y="150" width="900" height="16" rx="8" fill="${tint}" opacity="0.15"/><text x="140" y="260" font-family="sans-serif" font-size="48" font-weight="700" fill="#1d1f24">Step ${step} of 5</text><text x="140" y="320" font-family="sans-serif" font-size="28" fill="#6b7078">Add your photo so your team knows it's you</text><circle cx="600" cy="480" r="90" fill="${tint}" opacity="0.2"/><rect x="900" y="620" width="160" height="56" rx="12" fill="${tint}"/></svg>`;
    demoFiles.set(id, {
      name: `onboarding-step-${step}.svg`,
      type: "image/svg+xml",
      bytes: new TextEncoder().encode(svg),
    });
  }
  const src = `/api/slack/demo-files/${id}`;
  return {
    name: `Onboarding step ${step}.png`,
    thumb: src,
    full: src,
    width: 1200,
    height: 800,
  };
}

/** A short tone as a voice memo, and a one-page spec with its preview. */
function demoAudioAndSpec() {
  if (!demoFiles.has("FDEMO903")) {
    const rate = 8000;
    const seconds = 4;
    const samples = rate * seconds;
    const wav = new Uint8Array(44 + samples * 2);
    const view = new DataView(wav.buffer);
    const text = (at: number, value: string) =>
      [...value].forEach((c, i) => view.setUint8(at + i, c.charCodeAt(0)));
    text(0, "RIFF");
    view.setUint32(4, 36 + samples * 2, true);
    text(8, "WAVEfmt ");
    view.setUint32(16, 16, true);
    view.setUint16(20, 1, true);
    view.setUint16(22, 1, true);
    view.setUint32(24, rate, true);
    view.setUint32(28, rate * 2, true);
    view.setUint16(32, 2, true);
    view.setUint16(34, 16, true);
    text(36, "data");
    view.setUint32(40, samples * 2, true);
    for (let i = 0; i < samples; i++) {
      const swell = Math.abs(Math.sin((i / rate) * Math.PI * 1.5));
      const value = Math.sin((2 * Math.PI * 330 * i) / rate) * 6000 * swell;
      view.setInt16(44 + i * 2, Math.round(value), true);
    }
    demoFiles.set("FDEMO903", {
      name: "voice-memo.wav",
      type: "audio/wav",
      bytes: wav,
    });
    const page = `<svg xmlns="http://www.w3.org/2000/svg" width="850" height="1100" viewBox="0 0 850 1100"><rect width="850" height="1100" fill="#fff"/><text x="80" y="140" font-family="sans-serif" font-size="44" font-weight="700" fill="#1d1f24">Onboarding spec</text><text x="80" y="200" font-family="sans-serif" font-size="22" fill="#6b7078">Version 3, for the Thursday release</text>${[
      0, 1, 2, 3, 4, 5, 6, 7,
    ]
      .map(
        (i) =>
          `<rect x="80" y="${260 + i * 48}" width="${560 + ((i * 97) % 130)}" height="14" rx="7" fill="#e3e5e9"/>`,
      )
      .join("")}</svg>`;
    demoFiles.set("FDEMO904", {
      name: "onboarding-spec-page.svg",
      type: "image/svg+xml",
      bytes: new TextEncoder().encode(page),
    });
    demoFiles.set("FDEMO905", {
      name: "Onboarding spec.pdf",
      type: "application/pdf",
      bytes: new TextEncoder().encode("%PDF-1.4\n% demo\n"),
    });
  }
  return [
    {
      name: "Voice memo",
      audio: "/api/slack/demo-files/FDEMO903",
      durationMs: 4000,
      waveform: [
        12, 30, 55, 72, 64, 40, 22, 35, 60, 82, 90, 76, 50, 28, 18, 26, 48, 70,
        88, 94, 80, 58, 34, 20, 30, 52, 74, 86, 70, 46, 24, 14,
      ],
      download: "/api/slack/demo-files/FDEMO903",
      kind: "Audio",
      size: 64044,
    },
    {
      name: "Onboarding spec.pdf",
      preview: "/api/slack/demo-files/FDEMO904",
      width: 850,
      height: 1100,
      download: "/api/slack/demo-files/FDEMO905",
      kind: "PDF",
      size: 248000,
    },
  ];
}

// The demo instance has no Slack: each demo conversation keeps a short,
// in-memory history so the Channels place can be shown and posted to.
const demoHistories = new Map<string, any[]>();
function demoHistory(channelId: string): any[] {
  let history = demoHistories.get(channelId);
  if (history) return history;
  if (demoCreated.some((c) => c.id === channelId)) {
    history = [];
    demoHistories.set(channelId, history);
    return history;
  }
  const now = Math.floor(Date.now() / 1000);
  const people = [
    { userName: "Ada Lovelace", userId: "UDEMOADA" },
    { userName: "Grace Hopper", userId: "UDEMOGRACE" },
    { userName: "Alan Turing", userId: "UDEMOALAN" },
  ];
  const lines = [
    "Morning! The new onboarding flow is on staging.",
    "Nice. I'll give it a spin after standup.",
    "Found one thing: the second step skips the avatar upload on Safari.",
    "Good catch, I'll pick it up.",
    "Shipped the fix, it's on staging again.",
    "Looks great now 🎉",
  ];
  // The fourth line is the demo reader's own, so Edit and Delete show.
  const you = { userName: "You", userId: "UDEMOYOU", mine: true };
  history = lines.map((text, index) => ({
    ts: `${now - 86400 - (lines.length - index) * 900}.000100`,
    text,
    ...(index === 3
      ? { ...you, source: text }
      : people[index % people.length]!),
    isBot: false,
    replyCount: index === 2 ? 2 : 0,
    ...(index === 2
      ? {
          replyUsers: [{ name: "Grace Hopper" }, { name: "Alan Turing" }],
        }
      : {}),
    reactions:
      index === 5
        ? [
            {
              name: "tada",
              count: 3,
              emoji: "🎉",
              mine: true,
              people: ["Grace Hopper", "Alan Turing"],
            },
          ]
        : [],
  }));
  // #design has two messages pinned, as its Pinned tab lists them.
  if (channelId === "CDEMO0001")
    for (const index of [0, 4])
      if (history[index]) history[index].pinned = true;
  // #design had a huddle this morning; #general has one going now.
  if (channelId === "CDEMO0001" || channelId === "CDEMO0003")
    history.push({
      ts: `${now - (channelId === "CDEMO0001" ? 86400 - 100 : 600)}.000100`,
      text: "",
      userName: "Grace Hopper",
      userId: "UDEMOGRACE",
      isBot: false,
      reactions: [],
      huddle:
        channelId === "CDEMO0001"
          ? {
              startedAt: now - 86400 - 100,
              endedAt: now - 86400 - 100 + 32 * 60,
              count: 5,
              people: [
                { name: "Grace Hopper" },
                { name: "Ada Lovelace" },
                { name: "Alan Turing" },
                { name: "You" },
              ],
            }
          : {
              startedAt: now - 600,
              count: 2,
              people: [{ name: "Grace Hopper" }, { name: "Alan Turing" }],
            },
    });
  // #design was renamed a while back, shown as Slack's dim line.
  if (channelId === "CDEMO0001")
    history.unshift({
      ts: `${now - 86400 - 7200}.000100`,
      text: "",
      userName: "Ada Lovelace",
      userId: "UDEMOADA",
      isBot: false,
      reactions: [],
      event: "renamed the channel from #design-team to #design",
    });
  // …and given a topic with a link, which draws as one.
  if (channelId === "CDEMO0001")
    history.splice(1, 0, {
      ts: `${now - 86400 - 7100}.000100`,
      text: "",
      userName: "Grace Hopper",
      userId: "UDEMOGRACE",
      isBot: false,
      reactions: [],
      event:
        "set the channel topic: Crit is Thursday at 2, notes in [the crit doc](https://example.test/crit)",
    });
  // Four people joined #general today, folded into one dim line.
  if (channelId === "CDEMO0003")
    history.push(
      ...[
        { name: "Sam Patel", id: "UDEMO0004" },
        { name: "Morgan Lee", id: "UDEMO0003" },
        { name: "Jamie Rivera", id: "UDEMO0002" },
        { name: "Alex Kim", id: "UDEMO0001" },
      ].map((person, index) => ({
        ts: `${now - 1500 + index * 60}.000100`,
        text: "",
        userName: person.name,
        userId: person.id,
        isBot: false,
        reactions: [],
        joined: true,
      })),
    );
  // #engineering has one very long message, which folds behind Show more.
  if (channelId === "CDEMO0002")
    history.push({
      ts: `${now - 86400 + 150}.000100`,
      text: [
        "Release notes for this week, one line per change:",
        ...Array.from(
          { length: 32 },
          (_, index) =>
            `${index + 1}. ${["Faster search", "Calmer retries", "Smaller bundles", "Clearer errors"][index % 4]} in part ${Math.floor(index / 4) + 1}`,
        ),
        "Shout if anything looks off.",
      ].join("\n"),
      userName: "Alan Turing",
      userId: "UDEMOALAN",
      isBot: false,
      reactions: [],
    });
  // #design shares two screens, to browse in the lightbox.
  if (channelId === "CDEMO0001")
    history.push({
      ts: `${now - 86400 + 200}.000100`,
      text: "The two onboarding screens, before and after",
      userName: "Ada Lovelace",
      userId: "UDEMOADA",
      isBot: false,
      reactions: [],
      files: [demoMockup(1, "#5b6cf0"), demoMockup(2, "#2fa37a")],
    });
  // #design has a voice memo and a PDF, as Slack shows audio and documents.
  if (channelId === "CDEMO0001")
    history.push({
      ts: `${now - 86400 + 250}.000100`,
      text: "Quick voice note on the copy, and the spec",
      userName: "Grace Hopper",
      userId: "UDEMOGRACE",
      isBot: false,
      reactions: [],
      files: demoAudioAndSpec(),
    });
  // #design carries one message in every rich text shape Slack draws.
  if (channelId === "CDEMO0001")
    history.push({
      ts: `${now - 86400 + 300}.000100`,
      text: "Release checklist for Thursday",
      userName: "Grace Hopper",
      userId: "UDEMOGRACE",
      isBot: false,
      replyCount: 0,
      reactions: [],
      rich: [
        {
          type: "section",
          inlines: [
            { type: "text", text: "Hey " },
            { type: "broadcast", range: "here" },
            { type: "text", text: ", the " },
            { type: "text", text: "release checklist", style: { bold: true } },
            { type: "text", text: " for " },
            { type: "date", ts: now + 3 * 86400 },
            { type: "text", text: ". Ping " },
            { type: "usergroup", name: "@platform" },
            { type: "text", text: " or " },
            { type: "user", id: "UDEMOADA", name: "Ada Lovelace" },
            { type: "text", text: " in " },
            { type: "channel", id: "CDEMO0002", name: "engineering" },
            { type: "text", text: ":" },
          ],
        },
        {
          type: "list",
          style: "ordered",
          indent: 0,
          offset: 0,
          items: [
            [{ type: "text", text: "Freeze main at noon" }],
            [
              { type: "text", text: "Run " },
              { type: "text", text: "bun run check", style: { code: true } },
            ],
          ],
        },
        {
          type: "list",
          style: "bullet",
          indent: 1,
          offset: 0,
          items: [
            [{ type: "text", text: "Typecheck and lint" }],
            [{ type: "text", text: "Old flow", style: { strike: true } }],
          ],
        },
        {
          type: "list",
          style: "ordered",
          indent: 0,
          offset: 2,
          items: [
            [
              { type: "text", text: "Post the notes in the " },
              {
                type: "link",
                url: "https://example.test/notes",
                text: "release doc",
              },
            ],
          ],
        },
        {
          type: "quote",
          inlines: [
            {
              type: "text",
              text: "Ship small, ship often.",
              style: { italic: true },
            },
          ],
        },
        { type: "code", text: "git tag v2.4.0\ngit push --tags" },
      ],
    });
  history.push({
    ts: `${now - 600}.000100`,
    text: "Release notes for this week are in the doc, shout if anything is missing.",
    ...people[0]!,
    isBot: false,
    replyCount: 0,
    reactions: [
      { name: "eyes", count: 1, emoji: "👀", people: ["Grace Hopper"] },
    ],
  });
  // #launches carries what apps post: a pull request card, an issue laid
  // out in blocks, and a link preview.
  if (channelId === "CDEMO0004") history.push(...demoAppMessages(now));
  demoHistories.set(channelId, history);
  return history;
}

/** App and bot messages for the demo, already in the web's shape. */
function demoAppMessages(now: number) {
  const app = (userName: string) => ({
    userName,
    isBot: true,
    replyCount: 0,
    reactions: [],
  });
  return [
    // A deploy bot's long report, which folds behind Show more.
    {
      ...app("Deploys"),
      ts: `${now - 3600}.000100`,
      text: "",
      attachments: [
        {
          color: "2eb67d",
          title: "Deployed web to production",
          text: Array.from(
            { length: 30 },
            (_, index) =>
              `• Step ${index + 1}: ${["build", "test", "upload", "verify", "promote"][index % 5]} passed`,
          ).join("\n"),
          footer: "acme/web",
        },
      ],
    },
    {
      ...app("GitHub"),
      ts: `${now - 3000}.000100`,
      text: "",
      attachments: [
        {
          color: "36a64f",
          title: "#42 Fix avatar upload on Safari",
          titleLink: "https://example.test/acme/web/pull/42",
          text: "The file input's *accept* attribute dropped HEIC. This widens it and adds a test.",
          fields: [
            { title: "Reviewers", value: "Grace Hopper", short: true },
            { title: "Checks", value: "12 passed", short: true },
          ],
          footer: "[acme/web](https://example.test/acme/web)",
        },
      ],
    },
    {
      ...app("Linear"),
      ts: `${now - 2400}.000100`,
      text: "",
      blocks: [
        { type: "header", text: "Onboarding: second step skips avatar" },
        {
          type: "section",
          text: "*ENG-118* moved to *In review* by Alan Turing",
          fields: ["*Priority*\nHigh", "*Cycle*\nCycle 24"],
        },
        {
          type: "context",
          items: [
            {
              kind: "image",
              image: { url: "/api/slack/demo-art/avatar.svg", alt: "" },
            },
            { kind: "text", text: "Alan Turing · Onboarding project" },
          ],
        },
        {
          type: "actions",
          buttons: [
            {
              text: "Open issue",
              url: "https://example.test/acme/issue/ENG-118",
            },
            { text: "Assign to me" },
          ],
        },
      ],
    },
    {
      ts: `${now - 1800}.000100`,
      userName: "Ada Lovelace",
      userId: "UDEMOADA",
      isBot: false,
      replyCount: 0,
      reactions: [],
      text: "Launch post draft: https://example.test/blog/onboarding-v2",
      attachments: [
        {
          service: { name: "Acme blog" },
          title: "Onboarding v2: a faster first five minutes",
          titleLink: "https://example.test/blog/onboarding-v2",
          text: "Three steps instead of six, an avatar upload that works everywhere, and a tour you can skip.",
          image: {
            url: "/api/slack/demo-art/cover.svg",
            alt: "Onboarding v2",
            width: 640,
            height: 336,
          },
        },
      ],
    },
    {
      ts: `${now - 1200}.000100`,
      userName: "Grace Hopper",
      userId: "UDEMOGRACE",
      isBot: false,
      replyCount: 0,
      reactions: [],
      text: "The walkthrough from Friday: https://youtu.be/aqz-KE-bpKQ",
      attachments: [
        {
          service: { name: "YouTube" },
          title: "Onboarding v2 walkthrough",
          titleLink: "https://youtu.be/aqz-KE-bpKQ",
          embed: embedFor("https://youtu.be/aqz-KE-bpKQ"),
          image: {
            url: "/api/slack/demo-art/cover.svg",
            alt: "Onboarding v2 walkthrough",
            width: 640,
            height: 336,
          },
        },
      ],
    },
    {
      ts: `${now - 900}.000100`,
      userName: "Alan Turing",
      userId: "UDEMOALAN",
      isBot: false,
      replyCount: 0,
      reactions: [],
      text: "Someone posted a clip of it: https://x.com/acme/status/1800000000000000000",
      attachments: [
        {
          service: { name: "X (formerly Twitter)" },
          title: "Acme (@acme) on X",
          titleLink: "https://x.com/acme/status/1800000000000000000",
          text: "Onboarding in three steps instead of six. Here is the new flow.",
          embed: embedFor("https://x.com/acme/status/1800000000000000000"),
          image: {
            url: "/api/slack/demo-art/cover.svg",
            alt: "",
            width: 640,
            height: 336,
          },
        },
      ],
    },
  ];
}

/** Pictures for the demo's app messages, drawn here so it needs no network. */
function demoArt(name: string): Response | undefined {
  const svg =
    name === "avatar.svg"
      ? `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32"><rect width="32" height="32" rx="8" fill="#7b6cf6"/><text x="16" y="21" font-size="14" font-family="sans-serif" fill="#fff" text-anchor="middle">AT</text></svg>`
      : name === "cover.svg"
        ? `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 640 336"><defs><linearGradient id="g" x2="1" y2="1"><stop offset="0" stop-color="#5b8def"/><stop offset="1" stop-color="#a46ce8"/></linearGradient></defs><rect width="640" height="336" fill="url(#g)"/><text x="320" y="180" font-size="44" font-family="sans-serif" font-weight="700" fill="#fff" text-anchor="middle">Onboarding v2</text></svg>`
        : undefined;
  return svg
    ? new Response(svg, { headers: { "Content-Type": "image/svg+xml" } })
    : undefined;
}

/** Where the demo's reader has read each conversation to. */
const demoReads = new Map<string, string>();

async function demoChannelMessages(
  req: Request,
  url: URL,
  channelId: string,
): Promise<Response> {
  const history = demoHistory(channelId);
  if (req.method === "GET") {
    const threadTs = url.searchParams.get("thread_ts");
    if (threadTs && url.searchParams.get("parent") === "1") {
      // A thread the demo history does not hold (the demo Slack session's)
      // gets a stand-in first message, as its replies do below.
      const parent = history.find((m) => m.ts === threadTs) ?? {
        ts: threadTs,
        text: "Found one thing: the second step of onboarding skips the avatar upload on Safari.",
        userName: "Grace Hopper",
        userId: "UDEMOGRACE",
        isBot: false,
        replyCount: 3,
        reactions: [],
      };
      return Response.json({
        messages: [parent],
        hasMore: false,
        asUser: true,
      });
    }
    if (threadTs) {
      const replies = demoHistories.get(`${channelId}:${threadTs}`) ?? [
        {
          ts: `${Math.floor(Number(threadTs)) + 60}.000200`,
          text: "Same here on Safari 18.",
          userName: "Grace Hopper",
          isBot: false,
          replyCount: 0,
          reactions: [],
        },
        {
          ts: `${Math.floor(Number(threadTs)) + 120}.000300`,
          text: "It's the file input's accept attribute, fix incoming.",
          userName: "Alan Turing",
          isBot: false,
          replyCount: 0,
          reactions: [],
        },
      ];
      demoHistories.set(`${channelId}:${threadTs}`, replies);
      return Response.json({ messages: replies, hasMore: false, asUser: true });
    }
    // #engineering opens with its last two messages new, until read.
    const lastRead =
      url.searchParams.get("read") === "1"
        ? (demoReads.get(channelId) ??
          (channelId === "CDEMO0002" ? history.at(-3)?.ts : history.at(-1)?.ts))
        : undefined;
    return Response.json({
      messages: history,
      hasMore: false,
      asUser: true,
      ...(lastRead ? { lastRead } : {}),
    });
  }
  if (req.method === "POST") {
    const parsed = PostMessageBody.safeParse(
      await req.json().catch(() => null),
    );
    if (!parsed.success)
      return Response.json({ error: "text required" }, { status: 400 });
    const body = parsed.data;
    const text = body.text;
    const files = body.files.map((shared) => {
      const file = demoFiles.get(shared.id);
      return {
        name: shared.title,
        ...(file?.type.startsWith("image/")
          ? { thumb: `/api/slack/demo-files/${shared.id}` }
          : {}),
        ...(file?.type.startsWith("video/")
          ? { video: `/api/slack/demo-files/${shared.id}` }
          : {}),
      };
    });
    const message = {
      ts: `${Math.floor(Date.now() / 1000)}.${String(Date.now() % 1000).padStart(6, "0")}`,
      text,
      ...(files.length ? { files } : {}),
      source: text,
      mine: true,
      userId: "UDEMOYOU",
      userName: "You",
      isBot: false,
      replyCount: 0,
      reactions: [],
    };
    if (body?.thread_ts) {
      const key = `${channelId}:${body.thread_ts}`;
      demoHistories.set(key, [...(demoHistories.get(key) ?? []), message]);
      const parent = history.find((m) => m.ts === body.thread_ts);
      if (parent) parent.replyCount = (parent.replyCount || 0) + 1;
    } else history.push(message);
    return Response.json({ ok: true, ts: message.ts });
  }
  if (req.method === "PATCH" || req.method === "DELETE") {
    // A thread's replies live under `<channel>:<parent ts>`.
    const lists = [...demoHistories.entries()]
      .filter(([key]) => key === channelId || key.startsWith(`${channelId}:`))
      .map(([, list]) => list);
    if (req.method === "DELETE") {
      const ts = url.searchParams.get("ts");
      for (const list of lists) {
        const index = list.findIndex((m) => m.ts === ts && m.mine);
        if (index >= 0) {
          list.splice(index, 1);
          return Response.json({ ok: true });
        }
      }
      return Response.json(
        { error: messageChangeError("cant_delete_message", "delete") },
        { status: 502 },
      );
    }
    const body = EditMessageBody.safeParse(await req.json().catch(() => null));
    if (!body.success)
      return Response.json({ error: "ts and text required" }, { status: 400 });
    const message = lists.flat().find((m) => m.ts === body.data.ts && m.mine);
    if (!message)
      return Response.json(
        { error: messageChangeError("cant_update_message", "edit") },
        { status: 502 },
      );
    message.text = body.data.text;
    message.source = body.data.text;
    message.edited = true;
    return Response.json({
      ok: true,
      text: body.data.text,
      source: body.data.text,
    });
  }
  return Response.json({ error: "Not found" }, { status: 404 });
}

async function demoReaction(
  req: Request,
  channelId: string,
): Promise<Response> {
  const body = (await req.json().catch(() => null)) as {
    ts?: string;
    name?: string;
    remove?: boolean;
  } | null;
  const message = demoHistory(channelId).find((m) => m.ts === body?.ts);
  if (!message || !body?.name)
    return Response.json({ error: "message_not_found" }, { status: 404 });
  const reactions: any[] = message.reactions ?? [];
  const existing = reactions.find((r) => r.name === body.name);
  if (body.remove) {
    if (existing?.mine) {
      existing.count -= 1;
      existing.mine = false;
    }
  } else if (existing && !existing.mine) {
    existing.count += 1;
    existing.mine = true;
  } else if (!existing) {
    const { reactionDisplay } = await import("../../agents/slack/emoji");
    reactions.push({
      name: body.name,
      count: 1,
      mine: true,
      ...reactionDisplay(body.name, new Map()),
    });
  }
  message.reactions = reactions.filter((r) => r.count > 0);
  return Response.json({ ok: true });
}

/** Search over the demo's shared files, by name: words only, as in
 *  demoSearch. */
function demoFileSearch(query: string, sort: "score" | "timestamp") {
  const words = query
    .toLowerCase()
    .split(/\s+/)
    .filter((term) => term && !/^[a-z]+:[^:]/.test(term));
  const now = Math.floor(Date.now() / 1000);
  const mockup = (step: number) => {
    const shot = demoMockup(step, "#4f7cff");
    return { ...shot, kind: "PNG", size: 180000 };
  };
  const shared: SlackMessageFile[] = [
    mockup(1),
    mockup(2),
    ...demoAudioAndSpec(),
  ];
  const all = shared.map((file, index) => ({
    file,
    userName: index % 2 ? "Grace Hopper" : "Ada Lovelace",
    at: now - 86400 - index * 3600,
  }));
  const files = all.filter(({ file }) =>
    words.every((word) => file.name.toLowerCase().includes(word)),
  );
  if (sort === "timestamp") files.sort((a, b) => b.at - a.at);
  return { files, total: files.length, page: 1, pages: 1 };
}

/** Search over the demo's in-memory conversations. */
function demoSearch(query: string, sort: "score" | "timestamp") {
  const terms = query.toLowerCase().split(/\s+/).filter(Boolean);
  // Slack's in:#name keeps to one channel.
  const scope = terms.find((term) => term.startsWith("in:#"))?.slice(4);
  const scopeId = terms
    .map((term) => /^in:<#([a-z0-9]+)/.exec(term)?.[1])
    .find(Boolean);
  // Slack's in:<@person> keeps to your direct message with them.
  const scopePerson = terms
    .map((term) => /^in:<@([a-z0-9]+)/.exec(term)?.[1])
    .find(Boolean);
  // Other modifiers (from:, has:, on:, after:) narrow the real search; the
  // demo leaves them out of the words to match.
  const words = terms.filter((term) => !/^[a-z]+:[^:]/.test(term));
  const conversations = demoConversations().conversations;
  const results = [];
  for (const conversation of conversations) {
    if (scope && conversation.name.toLowerCase() !== scope) continue;
    if (scopeId && conversation.id.toLowerCase() !== scopeId) continue;
    if (
      scopePerson &&
      (conversation.kind !== "dm" ||
        conversation.userId?.toLowerCase() !== scopePerson)
    )
      continue;
    const history = demoHistory(conversation.id);
    const threads = [...demoHistories.entries()].filter(([key]) =>
      key.startsWith(`${conversation.id}:`),
    );
    const candidates = [
      ...history.map((message) => ({ message, threadTs: undefined })),
      ...threads.flatMap(([key, replies]) =>
        replies.map((message) => ({
          message,
          threadTs: key.slice(conversation.id.length + 1),
        })),
      ),
    ];
    for (const { message, threadTs } of candidates) {
      const text = String(message.text || "").toLowerCase();
      if (!words.every((word) => text.includes(word))) continue;
      results.push({
        channelId: conversation.id,
        channelName: conversation.name,
        isDirect: conversation.kind === "dm",
        ...(threadTs ? { threadTs } : {}),
        message: { ...message, replyCount: 0 },
      });
    }
  }
  if (sort === "timestamp")
    results.sort((a, b) => Number(b.message.ts) - Number(a.message.ts));
  return { results, total: results.length, page: 1, pages: 1 };
}

/** The demo's mentions of its reader, newest first. */
/** When the demo's mentions are dated from, fixed at the first ask so a
 *  poll does not see them as new. */
let demoActivityAt = 0;

function demoActivity() {
  demoActivityAt ||= Math.floor(Date.now() / 1000);
  const now = demoActivityAt;
  const people = {
    ada: { userName: "Ada Lovelace", userId: "UDEMOADA" },
    grace: { userName: "Grace Hopper", userId: "UDEMOGRACE" },
    alan: { userName: "Alan Turing", userId: "UDEMOALAN" },
  };
  const item = (
    channelId: string,
    channelName: string,
    isDirect: boolean,
    who: { userName: string; userId: string },
    ago: number,
    text: string,
    threadTs?: string,
  ) => ({
    channelId,
    channelName,
    isDirect,
    ...(threadTs ? { threadTs } : {}),
    message: {
      ts: `${now - ago}.000100`,
      text,
      ...who,
      isBot: false,
      replyCount: 0,
      reactions: [],
    },
  });
  const design = demoHistory("CDEMO0001")[2];
  return [
    item(
      "CDEMO0002",
      "engineering",
      false,
      people.grace,
      300,
      "[[@You]] can you sign off the release notes before 4?",
    ),
    item(
      "CDEMO0001",
      "design",
      false,
      people.alan,
      3600,
      "[[@You]] the Safari fix is ready for a look",
      design?.ts,
    ),
    item(
      "CDEMO0004",
      "launches",
      false,
      people.ada,
      86400 + 600,
      "Thanks [[@You]], the launch post reads much better now.",
    ),
  ];
}

function demoThreads() {
  const parent = demoHistory("CDEMO0001")[2];
  const key = `CDEMO0001:${parent.ts}`;
  const replies = demoHistories.get(key) ?? [
    {
      ts: `${Math.floor(Number(parent.ts)) + 60}.000200`,
      text: "Same here on Safari 18.",
      userName: "Grace Hopper",
      isBot: false,
      replyCount: 0,
      reactions: [],
    },
    {
      ts: `${Math.floor(Number(parent.ts)) + 120}.000300`,
      text: "It's the file input's *accept* attribute, fix incoming.",
      userName: "Alan Turing",
      isBot: false,
      replyCount: 0,
      reactions: [
        {
          name: "+1",
          count: 2,
          emoji: "👍",
          people: ["Grace Hopper", "Ada Lovelace"],
        },
      ],
    },
  ];
  demoHistories.set(key, replies);
  const release = demoHistory("CDEMO0002").at(-1);
  const now = Math.floor(Date.now() / 1000);
  return [
    {
      channelId: "CDEMO0001",
      channelName: "design",
      isDirect: false,
      parent,
      latest: replies.slice(-2),
      replyCount: replies.length,
      latestReply: replies.at(-1).ts,
    },
    {
      channelId: "CDEMO0002",
      channelName: "engineering",
      isDirect: false,
      parent: { ...release, replyCount: 4 },
      latest: [
        {
          ts: `${now - 400}.000100`,
          text: "Added the billing changes under *Fixes*.",
          userName: "Grace Hopper",
          isBot: false,
          replyCount: 0,
          reactions: [],
        },
        {
          ts: `${now - 200}.000100`,
          text: "Thanks, shipping it at 4.",
          userName: "Ada Lovelace",
          isBot: false,
          replyCount: 0,
          reactions: [],
        },
      ],
      replyCount: 4,
      latestReply: `${now - 200}.000100`,
    },
  ];
}

function demoSent() {
  const now = Math.floor(Date.now() / 1000);
  return {
    messages: [
      {
        channelId: "CDEMO0002",
        channelName: "engineering",
        isDirect: false,
        ts: `${now - 300}.000100`,
        threadTs: `${now - 600}.000100`,
        text: "Can we hold the release until the billing fix lands?",
      },
      {
        channelId: "DDEMO0001",
        channelName: "Ada Lovelace",
        isDirect: true,
        ts: `${now - 3600}.000100`,
        text: "Sure, I'll look at it after lunch.",
      },
      {
        channelId: "CDEMO0001",
        channelName: "design",
        isDirect: false,
        ts: `${now - 86400 * 2}.000100`,
        text: "New onboarding mocks are in the *Figma* file.",
      },
    ],
  };
}

/** Demo workspace emoji: plain drawn badges, so nothing is fetched. */
const demoBadge = (fill: string, label: string) =>
  `data:image/svg+xml,${encodeURIComponent(
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32"><rect width="32" height="32" rx="8" fill="${fill}"/><text x="16" y="21" font-family="sans-serif" font-size="13" font-weight="700" text-anchor="middle" fill="#fff">${label}</text></svg>`,
  )}`;
const DEMO_CUSTOM_EMOJI = [
  { name: "lgtm", url: demoBadge("#2f9e5b", "OK") },
  { name: "ship-it", url: demoBadge("#3b6fd8", "GO") },
  { name: "this-is-fine", url: demoBadge("#d9822b", "!") },
];
