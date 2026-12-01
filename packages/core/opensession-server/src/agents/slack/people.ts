/**
 * A person's profile card in the Channels place: users.info plus
 * users.getPresence, read with the caller's own grant. Both are tier 4
 * methods, but a page of messages can name the same people many times, so the
 * profile is cached for five minutes and presence for one, and concurrent asks
 * share a call.
 */
import {
  statusOf,
  type SlackPerson,
  type SlackPersonStatus,
} from "../../shared/slack-person";
import { slackApiGet } from "./slack-api";

const PROFILE_TTL_MS = 5 * 60 * 1000;
const PRESENCE_TTL_MS = 60 * 1000;
const MAX_ENTRIES = 500;

interface Cached<T> {
  at: number;
  value: Promise<T>;
}

const g = globalThis as {
  __slackPeople?: Map<string, Cached<SlackPerson>>;
  __slackPresence?: Map<string, Cached<SlackPerson["presence"]>>;
};
const profiles: Map<string, Cached<SlackPerson>> = (g.__slackPeople ??=
  new Map());
const presences: Map<
  string,
  Cached<SlackPerson["presence"]>
> = (g.__slackPresence ??= new Map());

function remember<T>(
  map: Map<string, Cached<T>>,
  key: string,
  ttl: number,
  load: () => Promise<T>,
): Promise<T> {
  const hit = map.get(key);
  if (hit && Date.now() - hit.at < ttl) return hit.value;
  if (map.size >= MAX_ENTRIES) map.delete(map.keys().next().value!);
  const value = load();
  const entry = { at: Date.now(), value };
  map.set(key, entry);
  value.catch(() => {
    if (map.get(key) === entry) map.delete(key);
  });
  return value;
}

/** users.info's user as the card shows it. `emoji` turns `:name:` into a
 *  character or an image URL. */
export function personFromSlack(
  user: any,
  emoji: (name: string) => string | undefined,
): SlackPerson {
  const profile = user?.profile || {};
  const name = String(
    profile.real_name || user?.real_name || user?.name || user?.id || "",
  );
  const display = String(profile.display_name || "");
  const person: SlackPerson = {
    id: String(user?.id || ""),
    name,
    isBot: !!user?.is_bot,
    deleted: !!user?.deleted,
  };
  if (display && display !== name) person.displayName = display;
  if (profile.title) person.title = String(profile.title);
  const avatar = profile.image_192 || profile.image_72;
  if (avatar) person.avatarUrl = String(avatar);
  if (typeof user?.tz === "string") person.tz = user.tz;
  if (typeof user?.tz_offset === "number") person.tzOffset = user.tz_offset;
  const expires = Number(profile.status_expiration) || 0;
  const live = !expires || expires * 1000 > Date.now();
  if (live && profile.status_text)
    person.statusText = String(profile.status_text);
  const statusEmoji =
    live && typeof profile.status_emoji === "string"
      ? emoji(profile.status_emoji.replace(/^:|:$/g, ""))
      : undefined;
  if (statusEmoji) person.statusEmoji = statusEmoji;
  return person;
}

/** Their status or presence changed: read them again next time. */
export function forgetPerson(caller: string, userId: string): void {
  profiles.delete(`${caller}:${userId}`);
  presences.delete(`${caller}:${userId}`);
}

/** `userId`'s profile and presence, as `caller` may see them. */
export async function slackPerson(
  caller: string,
  token: string,
  userId: string,
): Promise<SlackPerson> {
  const profile = remember(
    profiles,
    `${caller}:${userId}`,
    PROFILE_TTL_MS,
    async () => {
      const data = await slackApiGet("users.info", { user: userId }, token);
      if (!data?.ok) throw new Error(data?.error || "users.info failed");
      const { customEmojiMap, standardEmoji } = await import("./emoji");
      const custom = await customEmojiMap().catch(
        () => new Map<string, string>(),
      );
      return personFromSlack(
        data.user,
        (name) => standardEmoji(name) ?? custom.get(name),
      );
    },
  );
  const presence = remember(
    presences,
    `${caller}:${userId}`,
    PRESENCE_TTL_MS,
    async () => {
      const data = await slackApiGet(
        "users.getPresence",
        { user: userId },
        token,
      ).catch(() => null);
      return data?.presence === "active"
        ? ("active" as const)
        : data?.presence === "away"
          ? ("away" as const)
          : undefined;
    },
  );
  const person = { ...(await profile) };
  const now = await presence.catch(() => undefined);
  if (now && !person.isBot) person.presence = now;
  return person;
}

const STATUS_CONCURRENCY = 4;

/** Presence and status for the people in the caller's direct messages, a few
 *  at a time over the same caches the profile card uses. Someone Slack will
 *  not describe is left out. */
export async function slackPeopleStatus(
  caller: string,
  token: string,
  ids: readonly string[],
): Promise<SlackPersonStatus[]> {
  const out: SlackPersonStatus[] = [];
  let next = 0;
  const worker = async () => {
    while (next < ids.length) {
      const id = ids[next++]!;
      const person = await slackPerson(caller, token, id).catch(() => null);
      if (person && !person.isBot && !person.deleted)
        out.push(statusOf(person));
    }
  };
  await Promise.all(
    Array.from({ length: Math.min(STATUS_CONCURRENCY, ids.length) }, worker),
  );
  return out;
}
