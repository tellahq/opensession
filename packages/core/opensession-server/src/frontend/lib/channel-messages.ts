import { emojiByChar, type EmojiEntry } from "./emoji";
// How the Channels place lays out a run of Slack messages: a day divider
// where the date changes, and a message from the same person within a few
// minutes of their last one tucked under it without a second name and photo.

import type { ChannelMessage } from "./api/slack-channels";
import { clockOptions } from "./time";

/** A follow-up this close to the author's previous message joins it. */
const GROUP_WINDOW_S = 5 * 60;

export type MessageItem =
  | { kind: "day"; key: string; label: string }
  | { kind: "new"; key: string }
  | { kind: "message"; key: string; message: ChannelMessage; head: boolean };

export function tsDate(ts: string): Date {
  return new Date(Number(ts) * 1000);
}

function author(message: ChannelMessage): string {
  return message.userId || `${message.isBot ? "bot:" : ""}${message.userName}`;
}

export function dayLabel(date: Date, now = new Date()): string {
  const day = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const diff = Math.round((today.getTime() - day.getTime()) / 86_400_000);
  if (diff === 0) return "Today";
  if (diff === 1) return "Yesterday";
  const format: Intl.DateTimeFormatOptions = {
    weekday: "long",
    month: "long",
    day: "numeric",
  };
  if (date.getFullYear() !== now.getFullYear()) format.year = "numeric";
  return date.toLocaleDateString([], format);
}

export function messageTime(ts: string): string {
  return tsDate(ts).toLocaleTimeString([], {
    hour: "numeric",
    minute: "2-digit",
    ...clockOptions(),
  });
}

/** Slack's timestamp tooltip: "Tuesday, December 1 at 3:05 PM". */
export function fullDate(ts: string, now = new Date()): string {
  const date = tsDate(ts);
  const format: Intl.DateTimeFormatOptions = {
    weekday: "long",
    month: "long",
    day: "numeric",
  };
  if (date.getFullYear() !== now.getFullYear()) format.year = "numeric";
  return `${date.toLocaleDateString([], format)} at ${messageTime(ts)}`;
}

/** Messages from others that arrived after `seen`, the newest you had in
 *  view: the count on "Jump to latest". */
export function newSince(
  messages: readonly ChannelMessage[],
  seen: string | undefined,
): number {
  if (!seen) return 0;
  return messages.filter(
    (m) => Number(m.ts) > Number(seen) && !m.mine && !m.pending,
  ).length;
}

/** Slack's bar over a conversation scrolled past its "New" line: "3 new
 *  messages since 9:41 AM", or since a day before today. */
export function unreadBannerLabel(
  messages: readonly ChannelMessage[],
  unreadFrom: string,
  now = new Date(),
): string {
  const count = messages.filter(
    (m) => Number(m.ts) >= Number(unreadFrom) && !m.mine && !m.pending,
  ).length;
  const date = tsDate(unreadFrom);
  const since =
    date.toDateString() === now.toDateString()
      ? messageTime(unreadFrom)
      : date.toLocaleDateString([], { month: "short", day: "numeric" });
  return `${count} new ${count === 1 ? "message" : "messages"} since ${since}`;
}

/** The first message someone else sent after `lastRead`, where Slack draws
 *  its "New" line. */
export function firstUnread(
  messages: readonly ChannelMessage[],
  lastRead: string | null,
): string | undefined {
  if (!lastRead) return undefined;
  return messages.find(
    (message) => Number(message.ts) > Number(lastRead) && !message.mine,
  )?.ts;
}

/** The ts one microsecond before `ts`: a read cursor that leaves the
 *  message at `ts` unread. */
export function tsBefore(ts: string): string {
  const [seconds = "0", fraction = ""] = ts.split(".");
  const micros =
    BigInt(seconds) * 1_000_000n +
    BigInt(fraction.padEnd(6, "0").slice(0, 6)) -
    1n;
  const whole = micros / 1_000_000n;
  const rest = micros % 1_000_000n;
  return `${whole}.${rest.toString().padStart(6, "0")}`;
}

/** `messages` in order, with day dividers, grouping heads and, before
 *  `unreadFrom`, the "New" line. */
export function layoutMessages(
  messages: readonly ChannelMessage[],
  now = new Date(),
  unreadFrom?: string,
): MessageItem[] {
  const out: MessageItem[] = [];
  let lastDay = "";
  let previous: ChannelMessage | undefined;
  for (const message of messages) {
    const date = tsDate(message.ts);
    const day = date.toDateString();
    if (day !== lastDay) {
      out.push({ kind: "day", key: `day:${day}`, label: dayLabel(date, now) });
      lastDay = day;
      previous = undefined;
    }
    if (message.ts === unreadFrom) {
      out.push({ kind: "new", key: "new" });
      previous = undefined;
    }
    // A join is one line with its own name, never a group's head; the
    // message after it starts a new group.
    // A run of joins folds into its first line, as Slack's "Also, …".
    const last = out.at(-1);
    if (
      message.joined &&
      last?.kind === "message" &&
      last.message.joined &&
      message.ts !== unreadFrom
    ) {
      last.message = {
        ...last.message,
        joinedOthers: [...(last.message.joinedOthers ?? []), message.userName],
      };
      previous = message;
      continue;
    }
    const head =
      !message.joined &&
      !message.event &&
      (!previous ||
        !!previous.joined ||
        !!previous.event ||
        author(previous) !== author(message) ||
        Number(message.ts) - Number(previous.ts) > GROUP_WINDOW_S ||
        (previous.replyCount ?? 0) > 0);
    out.push({ kind: "message", key: message.ts, message, head });
    previous = message;
  }
  return out;
}

/** The tail of a folded run of joins: "Also, Grace joined.", "Also, Grace
 *  and Sam joined.", "Also, Grace, Sam and 3 others joined." */
export function alsoJoined(others: readonly string[]): string {
  if (!others.length) return "";
  if (others.length === 1) return `Also, ${others[0]} joined.`;
  if (others.length <= 3)
    return `Also, ${others.slice(0, -1).join(", ")} and ${others.at(-1)} joined.`;
  const rest = others.length - 2;
  return `Also, ${others.slice(0, 2).join(", ")} and ${rest} others joined.`;
}

/** "1 reply", "2 replies". */
export function replySummary(message: ChannelMessage): string {
  const count = message.replyCount ?? 0;
  return `${count} ${count === 1 ? "reply" : "replies"}`;
}

/** "just now", "45 minutes ago", "3 hours ago", "2 days ago", as Slack
 *  words a thread's last reply. */
export function timeAgo(ts: string, now = Date.now()): string {
  const seconds = Math.max(0, (now - tsDate(ts).getTime()) / 1000);
  const unit = (n: number, word: string) =>
    `${n} ${word}${n === 1 ? "" : "s"} ago`;
  if (seconds < 60) return "just now";
  if (seconds < 3600) return unit(Math.floor(seconds / 60), "minute");
  if (seconds < 86_400) return unit(Math.floor(seconds / 3600), "hour");
  if (seconds < 30 * 86_400) return unit(Math.floor(seconds / 86_400), "day");
  return tsDate(ts).toLocaleDateString([], { month: "short", day: "numeric" });
}

/** A list row's time: the clock today, "Yesterday", then the date. */
export function shortWhen(date: Date, now = new Date()): string {
  const day = (d: Date) =>
    new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  const diff = Math.round((day(now) - day(date)) / 86_400_000);
  if (diff === 0)
    return date.toLocaleTimeString([], {
      hour: "numeric",
      minute: "2-digit",
      ...clockOptions(),
    });
  if (diff === 1) return "Yesterday";
  const format: Intl.DateTimeFormatOptions = { month: "short", day: "numeric" };
  if (date.getFullYear() !== now.getFullYear()) format.year = "numeric";
  return date.toLocaleDateString([], format);
}

/** "Louise, Michiel and 2 others": who is in a thread. */
export function peopleLine(names: readonly string[]): string {
  const unique = [...new Set(names.filter(Boolean))];
  if (unique.length <= 2) return unique.join(" and ");
  if (unique.length === 3) return `${unique[0]}, ${unique[1]} and ${unique[2]}`;
  return `${unique[0]}, ${unique[1]} and ${unique.length - 2} others`;
}

/** Reactions after the person toggled `name`. */
/** How a reaction draws before Slack has it: a character, or a workspace
 *  emoji's image. */
export interface ReactionLook {
  emoji?: string;
  url?: string;
}

/** A picked emoji as a reaction: a workspace one by its image, since its
 *  `char` is only its ":name:". */
export function reactionLook(entry: EmojiEntry): ReactionLook {
  return entry.url ? { url: entry.url } : { emoji: entry.char };
}

export function toggledReactions(
  message: ChannelMessage,
  name: string,
  look?: ReactionLook,
): NonNullable<ChannelMessage["reactions"]> {
  const reactions = message.reactions ?? [];
  const existing = reactions.find((r) => r.name === name);
  if (!existing)
    return [
      ...reactions,
      { name, count: 1, emoji: look?.emoji, url: look?.url, mine: true },
    ];
  if (existing.mine) {
    return existing.count <= 1
      ? reactions.filter((r) => r.name !== name)
      : reactions.map((r) =>
          r.name === name ? { ...r, count: r.count - 1, mine: false } : r,
        );
  }
  return reactions.map((r) =>
    r.name === name ? { ...r, count: r.count + 1, mine: true } : r,
  );
}

/**
 * Who reacted, for the hover on a reaction: "You, Ada and 2 others reacted".
 * The emoji sits right below, so only a screen reader hears its name
 * (`withEmoji`). Without any name (Slack listed nobody) it is only the
 * emoji's name.
 */
export function reactedLabel(
  reaction: {
    name: string;
    count: number;
    mine?: boolean;
    people?: string[];
  },
  { withEmoji = false }: { withEmoji?: boolean } = {},
): string {
  const emoji = `:${reaction.name}:`;
  const names = [
    ...(reaction.mine ? ["You"] : []),
    ...(reaction.people ?? []),
  ].slice(0, Math.max(reaction.count, 1));
  if (!names.length) return emoji;
  const others = reaction.count - names.length;
  if (others > 0) names.push(others === 1 ? "1 other" : `${others} others`);
  const list =
    names.length === 1
      ? names[0]
      : `${names.slice(0, -1).join(", ")} and ${names.at(-1)}`;
  return withEmoji ? `${list} reacted with ${emoji}` : `${list} reacted`;
}

/** The reactions offered one click away, as Slack's own quick bar. */
export const QUICK_REACTIONS: readonly { name: string; emoji: string }[] = [
  { name: "+1", emoji: "👍" },
  { name: "white_check_mark", emoji: "✅" },
  { name: "eyes", emoji: "👀" },
  { name: "raised_hands", emoji: "🙌" },
  { name: "heart", emoji: "❤️" },
  { name: "joy", emoji: "😂" },
];

/** Up in an empty composer edits this one, as in Slack: the person's
 *  latest message in the list. */
export function lastEditable(
  messages: readonly ChannelMessage[],
): ChannelMessage | undefined {
  return messages.findLast((m) => m.mine && m.source !== undefined);
}

/** Slack's "+:emoji:" shortcut: a message that is only that reacts to the
 *  latest message instead of being sent. The emoji's name, or undefined. */
export function plusReaction(text: string): string | undefined {
  const typed = text.trim();
  const code = /^\+:([a-z0-9_+'-]+(?:::skin-tone-[2-6])?):$/i.exec(typed)?.[1];
  // The composer turns a finished ":name:" into its character.
  return (
    code ??
    (typed.startsWith("+") ? emojiByChar(typed.slice(1))?.name : undefined)
  );
}
