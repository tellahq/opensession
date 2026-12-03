/**
 * The conversations a person sees in their own Slack sidebar: the channels
 * they are in, their direct messages and their group messages, each with
 * whether something new waits there. Backs the Channels place, which shows a
 * person's Slack inside Open Session with their own grant.
 *
 * Slack gives a user token no unread counts in one call, so the state of each
 * conversation is read with `conversations.info` (the read cursor, and for a
 * direct message the latest message and an unread count) plus, for a channel
 * whose info carries no latest message, one `conversations.history` call.
 * Those reads are cached per person and refreshed a bounded number at a time,
 * stalest first, so a poll costs a handful of Slack calls however many
 * conversations someone has.
 */
import { resolveSlackUser, slackApiGet } from "./slack-api";

export type SlackConversationKind = "channel" | "private" | "dm" | "group";

export interface SlackConversation {
  id: string;
  /** Channel name without `#`, or the other person's (people's) names. */
  name: string;
  kind: SlackConversationKind;
  /** A direct message: the other person. */
  userId?: string;
  avatarUrl?: string;
  /** A group message: the other people, by name and picture. */
  members?: SlackConversationMember[];
  /** Something newer than the person's read cursor. Absent until known. */
  unread?: boolean;
  /** A direct or group message: how many unread messages. */
  unreadCount?: number;
  /** The newest message's ts, when known. */
  latestTs?: string;
}

export interface SlackConversationMember {
  name: string;
  avatarUrl?: string;
}

export interface SlackConversationsPayload {
  conversations: SlackConversation[];
  /** False when the grant predates the direct-message scopes. */
  directMessages: boolean;
}

interface ConversationState {
  at: number;
  lastRead?: string;
  latestTs?: string;
  unreadCount?: number;
  isOpen?: boolean;
}

interface Directory {
  token: string;
  at: number;
  conversations: SlackConversation[];
  directMessages: boolean;
  states: Map<string, ConversationState>;
  /** Slack's own ranking of each conversation, highest most active.
   *  Absent on a directory kept from before it was read. */
  priority?: Map<string, number>;
  pending?: Promise<void>;
}

const LIST_TTL_MS = 5 * 60 * 1000;
const STATE_TTL_MS = 90 * 1000;
/** Slack calls one request may spend refreshing state. */
const REFRESH_BUDGET = 30;
const REFRESH_CONCURRENCY = 5;
/** Group messages one request may name from their members. */
const GROUP_NAME_BUDGET = 20;
const MAX_PAGES = 5;
/** A direct message Slack no longer shows open still lists for this long
 *  after its last message. */
const RECENT_DM_MS = 14 * 24 * 60 * 60 * 1000;

const g = globalThis as {
  __slackConversationDirectory?: Map<string, Directory>;
};
const directories: Map<string, Directory> = (g.__slackConversationDirectory ??=
  new Map());

/** `mpdm-ada--grace--kent-1` → `ada, grace, kent`. */
export function groupMessageName(raw: string): string {
  const inner = raw.replace(/^mpdm-/, "").replace(/-\d+$/, "");
  const names = inner.split("--").filter(Boolean);
  return names.length ? names.join(", ") : raw;
}

/** A group message's members never change (Slack makes a new one when
 *  someone is added), so their ids are kept for good once read. */
const groupMemberIds: Map<string, string[]> = ((
  globalThis as { __slackGroupMemberIds?: Map<string, string[]> }
).__slackGroupMemberIds ??= new Map());

/** `names` as Slack writes a group message's title: everyone but you. */
export function groupTitle(names: string[]): string {
  return names.join(", ");
}

/**
 * The people in group message `channelId` other than `selfId`, with their
 * names and pictures, or undefined when Slack would not say.
 */
export async function groupMessageMembers(
  channelId: string,
  token: string,
  selfId: string | undefined,
): Promise<SlackConversationMember[] | undefined> {
  let ids = groupMemberIds.get(channelId);
  if (!ids) {
    const data = await slackApiGet(
      "conversations.members",
      { channel: channelId, limit: 20 },
      token,
    ).catch(() => null);
    if (!data?.ok || !Array.isArray(data.members)) return undefined;
    ids = data.members.filter((id: unknown) => typeof id === "string");
    groupMemberIds.set(channelId, ids!);
  }
  const others = ids!.filter((id) => id !== selfId);
  if (!others.length) return undefined;
  return Promise.all(
    others.map(async (id) => {
      const user = await resolveSlackUser(id).catch(() => ({
        name: id,
        avatarUrl: undefined,
      }));
      return {
        name: user.name,
        ...(user.avatarUrl ? { avatarUrl: user.avatarUrl } : {}),
      };
    }),
  );
}

/** A group message's title and members, falling back to its Slack handle
 *  (`mpdm-ada--grace--kent-1`) when the members can't be read. */
export async function groupMessageView(
  channelId: string,
  rawName: string,
  caller: string,
  token: string,
): Promise<{ name: string; members?: SlackConversationMember[] }> {
  const selfId = await slackSelfId(caller, token);
  const members = await groupMessageMembers(channelId, token, selfId);
  return members
    ? { name: groupTitle(members.map((m) => m.name)), members }
    : { name: groupMessageName(rawName) };
}

export function conversationKind(channel: {
  is_im?: boolean;
  is_mpim?: boolean;
  is_private?: boolean;
  is_group?: boolean;
}): SlackConversationKind {
  if (channel.is_im) return "dm";
  if (channel.is_mpim) return "group";
  if (channel.is_private || channel.is_group) return "private";
  return "channel";
}

function tsNumber(ts: string | undefined): number {
  return ts ? Number(ts) || 0 : 0;
}

/** Whether `state` says something waits past the read cursor. */
export function isUnread(
  kind: SlackConversationKind,
  state: ConversationState | undefined,
): boolean | undefined {
  if (!state) return undefined;
  if ((kind === "dm" || kind === "group") && state.unreadCount !== undefined)
    return state.unreadCount > 0;
  if (!state.latestTs) return false;
  if (!state.lastRead) return false;
  return tsNumber(state.latestTs) > tsNumber(state.lastRead);
}

/**
 * What the sidebar lists: channels alphabetically; direct and group messages
 * Slack keeps open or that had a message in the last two weeks, newest first.
 */
export function visibleConversations(
  conversations: SlackConversation[],
  states: Map<string, ConversationState>,
  now = Date.now(),
): SlackConversation[] {
  const out: SlackConversation[] = [];
  for (const conversation of conversations) {
    const state = states.get(conversation.id);
    const row: SlackConversation = {
      ...conversation,
      ...(state?.latestTs ? { latestTs: state.latestTs } : {}),
    };
    const unread = isUnread(conversation.kind, state);
    if (unread !== undefined) row.unread = unread;
    if (
      (conversation.kind === "dm" || conversation.kind === "group") &&
      state?.unreadCount
    )
      row.unreadCount = state.unreadCount;
    if (conversation.kind === "dm" || conversation.kind === "group") {
      if (!state) continue;
      const recent = now - tsNumber(state.latestTs) * 1000 < RECENT_DM_MS;
      if (!state.isOpen && !recent && !row.unread) continue;
    }
    out.push(row);
  }
  return out.sort((a, b) => {
    const aDm = a.kind === "dm" || a.kind === "group";
    const bDm = b.kind === "dm" || b.kind === "group";
    if (aDm !== bDm) return aDm ? 1 : -1;
    if (aDm) return tsNumber(b.latestTs) - tsNumber(a.latestTs);
    return a.name.localeCompare(b.name);
  });
}

async function pageConversations(
  types: string,
  token: string,
): Promise<{ channels: any[]; error?: string }> {
  const channels: any[] = [];
  let cursor = "";
  for (let page = 0; page < MAX_PAGES; page += 1) {
    const data = await slackApiGet(
      "users.conversations",
      {
        types,
        exclude_archived: true,
        limit: 1000,
        cursor: cursor || undefined,
      },
      token,
    );
    if (!data?.ok) {
      if (page === 0) return { channels, error: data?.error || "failed" };
      break;
    }
    channels.push(...(data.channels || []));
    cursor = data.response_metadata?.next_cursor || "";
    if (!cursor) break;
  }
  return { channels };
}

async function listConversations(
  token: string,
  /** The last listing, so group messages keep the names already read. */
  named?: Map<string, SlackConversation>,
): Promise<{
  conversations: SlackConversation[];
  directMessages: boolean;
  priority: Map<string, number>;
}> {
  let directMessages = true;
  let listed = await pageConversations(
    "public_channel,private_channel,mpim,im",
    token,
  );
  if (listed.error === "missing_scope") {
    // A grant from before Channels asked for im/mpim: channels still work.
    directMessages = false;
    listed = await pageConversations("public_channel,private_channel", token);
  }
  if (listed.error) throw new Error(listed.error);
  const conversations: SlackConversation[] = [];
  const priority = new Map<string, number>();
  for (const channel of listed.channels) {
    if (typeof channel?.id !== "string") continue;
    const rank = Number(channel.priority);
    if (Number.isFinite(rank) && rank > 0) priority.set(channel.id, rank);
    const kind = conversationKind(channel);
    if (kind === "dm") {
      if (typeof channel.user !== "string" || channel.user === "USLACKBOT")
        continue;
      const user = await resolveSlackUser(channel.user).catch(() => ({
        name: channel.user as string,
        avatarUrl: undefined,
      }));
      conversations.push({
        id: channel.id,
        name: user.name,
        kind,
        userId: channel.user,
        ...(user.avatarUrl ? { avatarUrl: user.avatarUrl } : {}),
      });
      continue;
    }
    if (typeof channel.name !== "string" || !channel.name) continue;
    const previous =
      kind === "group" ? named?.get(channel.id)?.members : undefined;
    conversations.push({
      id: channel.id,
      name: previous
        ? groupTitle(previous.map((m) => m.name))
        : kind === "group"
          ? groupMessageName(channel.name)
          : channel.name,
      kind,
      ...(previous ? { members: previous } : {}),
    });
  }
  return { conversations, directMessages, priority };
}

async function readState(
  conversation: SlackConversation,
  token: string,
): Promise<ConversationState | undefined> {
  const info = await slackApiGet(
    "conversations.info",
    { channel: conversation.id },
    token,
  ).catch(() => null);
  if (!info?.ok) return undefined;
  const channel = info.channel || {};
  const state: ConversationState = {
    at: Date.now(),
    ...(typeof channel.last_read === "string"
      ? { lastRead: channel.last_read }
      : {}),
    ...(typeof channel.latest?.ts === "string"
      ? { latestTs: channel.latest.ts }
      : {}),
    ...(typeof channel.unread_count_display === "number"
      ? { unreadCount: channel.unread_count_display }
      : {}),
    ...(typeof channel.is_open === "boolean"
      ? { isOpen: channel.is_open }
      : {}),
  };
  if (!state.latestTs && conversation.kind !== "dm") {
    const history = await slackApiGet(
      "conversations.history",
      { channel: conversation.id, limit: 1 },
      token,
    ).catch(() => null);
    const latest = history?.ok ? history.messages?.[0]?.ts : undefined;
    if (typeof latest === "string") state.latestTs = latest;
  }
  return state;
}

/**
 * Which conversations to read state for, oldest read first. Among those
 * never read (a cold start), Slack's own priority goes first, so the
 * direct messages someone is actually in show on the first round instead
 * of a later one.
 */
export function staleFirst(
  conversations: readonly SlackConversation[],
  states: ReadonlyMap<string, { at: number }>,
  priority: ReadonlyMap<string, number>,
  now: number,
): SlackConversation[] {
  return conversations
    .filter((c) => {
      const state = states.get(c.id);
      return !state || now - state.at > STATE_TTL_MS;
    })
    .sort(
      (a, b) =>
        (states.get(a.id)?.at ?? 0) - (states.get(b.id)?.at ?? 0) ||
        (priority.get(b.id) ?? 0) - (priority.get(a.id) ?? 0),
    );
}

async function refreshStates(directory: Directory): Promise<void> {
  const stale = staleFirst(
    directory.conversations,
    directory.states,
    directory.priority ?? new Map(),
    Date.now(),
  ).slice(0, REFRESH_BUDGET);
  let next = 0;
  const worker = async () => {
    while (next < stale.length) {
      const conversation = stale[next++]!;
      const state = await readState(conversation, directory.token);
      if (state) directory.states.set(conversation.id, state);
    }
  };
  await Promise.all(
    Array.from({ length: Math.min(REFRESH_CONCURRENCY, stale.length) }, worker),
  );
}

/** Name the group messages the sidebar shows from their members, the way
 *  Slack titles them, instead of from the handle Slack lists them by. */
async function nameGroups(directory: Directory, caller: string): Promise<void> {
  const unnamed = visibleConversations(
    directory.conversations,
    directory.states,
  )
    .filter((c) => c.kind === "group" && !c.members)
    .slice(0, GROUP_NAME_BUDGET);
  if (!unnamed.length) return;
  const selfId = await slackSelfId(caller, directory.token);
  const byId = new Map(directory.conversations.map((c) => [c.id, c]));
  let next = 0;
  const worker = async () => {
    while (next < unnamed.length) {
      const id = unnamed[next++]!.id;
      const members = await groupMessageMembers(id, directory.token, selfId);
      const conversation = byId.get(id);
      if (!members || !conversation) continue;
      conversation.members = members;
      conversation.name = groupTitle(members.map((m) => m.name));
    }
  };
  await Promise.all(
    Array.from(
      { length: Math.min(REFRESH_CONCURRENCY, unnamed.length) },
      worker,
    ),
  );
}

/**
 * `caller`'s conversations as their own Slack shows them. Coalesced per
 * caller, so two tabs polling at once share one round of Slack calls.
 */
export async function slackConversationsForUser(
  caller: string,
  token: string,
): Promise<SlackConversationsPayload> {
  let directory = directories.get(caller);
  if (!directory || directory.token !== token) {
    directory = {
      token,
      at: 0,
      conversations: [],
      directMessages: true,
      states: new Map(),
      priority: new Map(),
    };
    directories.set(caller, directory);
  }
  const current = directory;
  if (!current.pending) {
    current.pending = (async () => {
      if (Date.now() - current.at > LIST_TTL_MS) {
        const listed = await listConversations(
          token,
          new Map(current.conversations.map((c) => [c.id, c])),
        );
        current.conversations = listed.conversations;
        current.directMessages = listed.directMessages;
        current.priority = listed.priority;
        current.at = Date.now();
      }
      await refreshStates(current);
      await nameGroups(current, caller);
    })().finally(() => {
      current.pending = undefined;
    });
  }
  await current.pending;
  return {
    conversations: visibleConversations(current.conversations, current.states),
    directMessages: current.directMessages,
  };
}

/** The person joined or left a conversation: list it again on the next ask. */
export function forgetConversationList(caller: string): void {
  const directory = directories.get(caller);
  if (directory) directory.at = 0;
}

/** Slack said something happened in `channelId` (a message, an edit, a
 *  reaction): read its state first on everyone's next list refresh. */
export function noteConversationActivity(channelId: string): void {
  for (const directory of directories.values()) {
    const state = directory.states.get(channelId);
    if (state) state.at = 0;
  }
}

/** The person read `channelId` up to `ts`: clear its dot without a refetch. */
export function markConversationRead(
  caller: string,
  channelId: string,
  ts: string,
): void {
  const state = directories.get(caller)?.states.get(channelId);
  if (!state) return;
  state.lastRead = ts;
  // Marked unread from a message: the count is no longer known, so the dot
  // follows the read cursor instead.
  if (state.latestTs && tsNumber(ts) < tsNumber(state.latestTs))
    delete state.unreadCount;
  else if (state.unreadCount !== undefined) state.unreadCount = 0;
}

/** The person's own Slack user id, for telling their reactions apart. */
const selfIds = new Map<
  string,
  { token: string; id: string; teamUrl?: string }
>();
export async function slackSelfId(
  caller: string,
  token: string,
): Promise<string | undefined> {
  const cached = selfIds.get(caller);
  if (cached?.token === token) return cached.id;
  const auth = await slackApiGet("auth.test", {}, token).catch(() => null);
  if (!auth?.ok || typeof auth.user_id !== "string") return undefined;
  selfIds.set(caller, {
    token,
    id: auth.user_id,
    teamUrl: typeof auth.url === "string" ? auth.url : undefined,
  });
  return auth.user_id;
}

/** A conversation's own Slack link, from the workspace address auth.test
 *  gave (read once with the person's id). */
export async function slackConversationLink(
  caller: string,
  token: string,
  channelId: string,
): Promise<string | undefined> {
  await slackSelfId(caller, token);
  const base = selfIds.get(caller)?.teamUrl;
  return base ? `${base.replace(/\/?$/, "/")}archives/${channelId}` : undefined;
}
