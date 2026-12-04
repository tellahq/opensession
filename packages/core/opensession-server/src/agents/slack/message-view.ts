/**
 * Slack messages as the Channels place shows them: Slack's markup turned
 * into the tokens the web renders (lib/slack-markup.ts), authors resolved to
 * names and photos, reactions marked when they are the reader's own, files
 * reduced to what a message shows. Shared by the channel, thread, Threads
 * and Sent routes (server/routes/slack-channels.ts).
 */
import { hasLayoutBlocks, richAttachments, richBlocks } from "./rich-content";
import {
  isRichTextOnly,
  namesInText,
  richTextBlocks,
  richTextIds,
} from "./rich-text";
import { resolveSlackUser } from "./slack-api";
import { huddleRoomOf } from "../../shared/slack-huddle";
import { channelEventText } from "../../shared/slack-channel-event";

/** Message subtypes a channel shows besides plain messages. Joins, topic
 *  changes and the like stay out. */
export const SHOWN_SUBTYPES = new Set([
  "bot_message",
  "huddle_thread",
  "channel_join",
  "thread_broadcast",
  "file_share",
  "me_message",
]);

/** How many people a reaction names on hover; the rest are counted. */
const MAX_REACTION_PEOPLE = 20;

export interface SlackMessageFile {
  name: string;
  /** Proxied through /api/slack/file, for an image, or a video's poster. */
  thumb?: string;
  /** Proxied through /api/slack/file: an image at full size, for the
   *  lightbox. */
  full?: string;
  /** Proxied through /api/slack/file, for a video Slack can stream. */
  video?: string;
  /** A video's length, in ms. */
  durationMs?: number;
  width?: number;
  height?: number;
  /** Opens the file in Slack. */
  permalink?: string;
  /** Proxied through /api/slack/file, for an audio clip or voice memo. */
  audio?: string;
  /** A voice memo's loudness over time, 0 to 100, at most 48 bars. */
  waveform?: number[];
  /** Proxied first page of a PDF or document, Slack's thumbnail. */
  preview?: string;
  /** Proxied, saved to disk rather than shown. */
  download?: string;
  /** Slack's name for the kind of file: "PDF", "Zip", "Python". */
  kind?: string;
  /** In bytes. */
  size?: number;
}

const proxied = (url: string) =>
  `/api/slack/file?url=${encodeURIComponent(url)}`;

/** A video Slack transcoded to MP4: played inline, through the proxy, with
 *  its first frame as the poster. */
function videoFile(f: any): SlackMessageFile | null {
  if (!String(f.mimetype || "").startsWith("video/")) return null;
  const source = f.mp4 || f.url_private;
  if (typeof source !== "string") return null;
  const file: SlackMessageFile = {
    name: String(f.title || f.name || "video"),
    video: proxied(source),
  };
  if (typeof f.thumb_video === "string") file.thumb = proxied(f.thumb_video);
  const width = Number(f.thumb_video_w || f.original_w);
  const height = Number(f.thumb_video_h || f.original_h);
  if (width > 0 && height > 0) {
    file.width = width;
    file.height = height;
  }
  if (Number(f.duration_ms) > 0) file.durationMs = Number(f.duration_ms);
  if (typeof f.permalink === "string") file.permalink = f.permalink;
  return file;
}

/** `samples` evened out to at most `bars` values from 0 to 100. */
export function waveformBars(
  samples: unknown,
  bars = 48,
): number[] | undefined {
  if (!Array.isArray(samples)) return undefined;
  const values = samples.map(Number).filter((n) => Number.isFinite(n));
  if (values.length < 2) return undefined;
  const count = Math.min(bars, values.length);
  const out: number[] = [];
  for (let i = 0; i < count; i++) {
    const from = Math.floor((i * values.length) / count);
    const to = Math.max(
      from + 1,
      Math.floor(((i + 1) * values.length) / count),
    );
    const slice = values.slice(from, to);
    const peak = Math.max(...slice);
    out.push(Math.max(0, Math.min(100, Math.round(peak))));
  }
  return out;
}

/** The rest of a file: an audio clip, a document's first page, and how to
 *  save it. */
function fileExtras(f: any, file: SlackMessageFile): SlackMessageFile {
  const mime = String(f.mimetype || "");
  const isAudio = mime.startsWith("audio/") || f.subtype === "slack_audio";
  const audio = f.aac || f.mp4 || f.url_private;
  if (isAudio && typeof audio === "string") {
    file.audio = proxied(audio);
    if (Number(f.duration_ms) > 0) file.durationMs = Number(f.duration_ms);
    const bars = waveformBars(f.audio_wave_samples);
    if (bars) file.waveform = bars;
  }
  const preview =
    f.thumb_pdf || (!file.thumb && (f.thumb_720 || f.thumb_480 || f.thumb_360));
  if (!file.thumb && !isAudio && typeof preview === "string") {
    file.preview = proxied(preview);
    const width = Number(f.thumb_pdf_w || f.thumb_720_w);
    const height = Number(f.thumb_pdf_h || f.thumb_720_h);
    if (width > 0 && height > 0) {
      file.width = width;
      file.height = height;
    }
  }
  const source = f.url_private_download || f.url_private;
  if (typeof source === "string" && slackFileHost(source))
    file.download = `${proxied(source)}&download=1&name=${encodeURIComponent(
      String(f.name || f.title || "file"),
    )}`;
  if (typeof f.pretty_type === "string" && f.pretty_type)
    file.kind = f.pretty_type;
  if (Number(f.size) > 0) file.size = Number(f.size);
  return file;
}

const slackFileHost = (url: string) => {
  try {
    return new URL(url).hostname === "files.slack.com";
  } catch {
    return false;
  }
};

/** What a channel shows of a message's files: images and videos inline, the
 *  rest as a named link to Slack. */
export function messageFiles(files: unknown): SlackMessageFile[] {
  if (!Array.isArray(files)) return [];
  return files
    .filter((f: any) => f && typeof f === "object" && f.mode !== "tombstone")
    .map((f: any) => {
      const video = videoFile(f);
      if (video) return fileExtras(f, video);
      const thumb = f.thumb_720 || f.thumb_480 || f.thumb_360;
      const isImage = String(f.mimetype || "").startsWith("image/");
      return fileExtras(f, {
        name: String(f.title || f.name || "file"),
        ...(isImage && typeof thumb === "string"
          ? {
              thumb: proxied(thumb),
              ...(f.thumb_720_w || f.original_w
                ? { width: Number(f.thumb_720_w || f.original_w) }
                : {}),
              ...(f.thumb_720_h || f.original_h
                ? { height: Number(f.thumb_720_h || f.original_h) }
                : {}),
            }
          : {}),
        ...(isImage && typeof f.url_private === "string"
          ? { full: proxied(f.url_private) }
          : {}),
        ...(typeof f.permalink === "string" ? { permalink: f.permalink } : {}),
      });
    });
}

/**
 * Slack markup → the tokens the web renders: <url|label> → [label](url),
 * bare <url> → url, mentions, broadcasts and channel refs → [[@Name]],
 * [[@here]], [[#name]] tags, custom emoji → ![:name:](url) images, standard
 * emoji → unicode. Entities decode only after the <...> markup is consumed so
 * an escaped "&lt;" can't become fake markup; emoji run last so a decoded ":"
 * can join a shortcode.
 */
export async function renderSlackText(
  raw: string,
  emojify: (t: string) => string,
  /** User group handles by id, for a mention Slack sent without one. */
  groups?: ReadonlyMap<string, string>,
): Promise<string> {
  let text = raw
    .replace(/<(https?:[^|>]+)\|([^>]+)>/g, "[$2]($1)")
    .replace(/<(https?:[^>]+)>/g, "$1")
    .replace(/<!(here|channel|everyone)(\|[^>]*)?>/g, "[[@$1]]")
    .replace(/<!subteam\^[A-Z0-9]+\|@?([^>]+)>/g, "[[@$1]]")
    .replace(/<!subteam\^([A-Z0-9]+)>/g, (_, id: string) => {
      const handle = groups?.get(id);
      return `[[${handle ?? "@group"}]]`;
    })
    // A date, in the words its author gave it.
    .replace(/<!date\^\d+\^[^|>]*\|([^>]*)>/g, "$1")
    .replace(/<#[A-Z0-9]+\|([^>]*)>/g, "[[#$1]]")
    // Slack leaves a channel's name out more often than not.
    .replace(/<#[A-Z0-9]+>/g, "[[#channel]]");
  const mentionIds = [...text.matchAll(/<@(U[A-Z0-9]+)>/g)].map((m) => m[1]!);
  for (const id of [...new Set(mentionIds)]) {
    const u = await resolveSlackUser(id).catch(() => ({ name: "someone" }));
    text = text.replaceAll(`<@${id}>`, `[[@${u.name.split(" ")[0]}]]`);
  }
  return emojify(
    text.replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&"),
  );
}

/** A message's own text as its author edits it: Slack's markup kept (links,
 *  mention tokens), only the HTML entities Slack escapes decoded, so saving
 *  it unchanged sends back what was there. */
export function editableSource(raw: string): string {
  return raw.replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&");
}

/**
 * A converter for one reader: Slack message objects in, the web's message
 * shape out (null for a message the channel does not show). `inThread` drops
 * the thread summary, which a reply inside its own thread does not carry.
 */
export async function messageConverter(
  caller: string | undefined,
  grantToken: string | undefined,
): Promise<(m: any, opts?: { inThread?: boolean }) => Promise<any | null>> {
  const { customEmojiMap, emojifySlackText, reactionDisplay, standardEmoji } =
    await import("./emoji");
  const { personaName } = await import("../../server/config");
  const custom = await customEmojiMap(grantToken);
  const emojify = (t: string) => emojifySlackText(t, custom);
  const selfId =
    caller && grantToken
      ? await (
          await import("./conversations")
        )
          .slackSelfId(caller, grantToken)
          .catch(() => undefined)
      : undefined;
  // Who reacted, by name, for the hover on a reaction: the workspace roster
  // (one cached read), then users.info for anyone it lacks, such as an app.
  let roster: Promise<ReadonlyMap<string, string>> | undefined;
  const nameOf = async (id: string) => {
    roster ??= import("./user-directory")
      .then(({ slackMentionUsers }) => slackMentionUsers())
      .then((list) => new Map(list.map((u) => [u.id, u.name])))
      .catch(() => new Map());
    const known = (await roster).get(id);
    if (known) return known;
    const u = await resolveSlackUser(id).catch(() => null);
    return u?.name && u.name !== id ? u.name : undefined;
  };
  const reactionsOf = (m: any) =>
    Promise.all(
      (m.reactions || [])
        .filter((r: any) => r?.name && r?.count)
        .map(async (r: any) => {
          const users: string[] = Array.isArray(r.users)
            ? r.users.filter((id: unknown) => typeof id === "string")
            : [];
          const people = (
            await Promise.all(
              users
                .filter((id) => id !== selfId)
                .slice(0, MAX_REACTION_PEOPLE)
                .map(nameOf),
            )
          ).filter((name): name is string => !!name);
          return {
            name: r.name,
            count: r.count,
            ...(selfId && users.includes(selfId) ? { mine: true } : {}),
            ...(people.length ? { people } : {}),
            ...reactionDisplay(r.name, custom),
          };
        }),
    );

  // Channel names for links in rich text, from the reader's directory.
  let directory: Promise<ReadonlyMap<string, string>> | undefined;
  const channelNames = () =>
    (directory ??=
      caller && grantToken
        ? import("./channel-directory")
            .then(({ slackChannelsForUser }) =>
              slackChannelsForUser(caller, grantToken),
            )
            .then((list) => new Map(list.map((c) => [c.id, c.name])))
            .catch(() => new Map())
        : Promise.resolve(new Map()));
  const richTextOf = async (raw: any[], text: unknown) => {
    const ids = richTextIds(raw);
    const spelled = namesInText(text);
    const users = new Map<string, string>();
    await Promise.all(
      ids.users.map(async (id) => {
        const u = await resolveSlackUser(id).catch(() => null);
        if (u?.name) users.set(id, u.name);
      }),
    );
    const channels = new Map(spelled.channels);
    if (ids.channels.some((id) => !channels.has(id)))
      for (const [id, name] of await channelNames())
        if (!channels.has(id)) channels.set(id, name);
    // A mention Slack sent without its handle: the workspace's groups.
    const groups = new Map(spelled.groups);
    if (caller && grantToken && ids.groups.some((id) => !groups.has(id)))
      for (const [id, handle] of await import("./usergroups").then(
        ({ slackUserGroups }) => slackUserGroups(caller, grantToken),
      ))
        if (!groups.has(id)) groups.set(id, handle);
    return richTextBlocks(raw, {
      users,
      channels,
      groups,
      custom,
      standard: standardEmoji,
    });
  };

  return async (m, opts = {}) => {
    if (m?.type !== "message") return null;
    // A rename, topic, description or archive: one dim line.
    const event = channelEventText(m);
    if (m.subtype && !SHOWN_SUBTYPES.has(m.subtype) && !event) return null;
    // Someone joined: one dim line, as Slack draws it.
    const joined = m.subtype === "channel_join";
    const files = messageFiles(m.files);
    // A huddle: when it ran and who joined, the first few by name.
    const room =
      m.subtype === "huddle_thread" ? huddleRoomOf(m.room) : undefined;
    const huddle = room
      ? {
          startedAt: room.startedAt,
          ...(room.endedAt ? { endedAt: room.endedAt } : {}),
          count: room.people.length,
          people: await Promise.all(
            room.people.slice(0, 4).map(async (id) => {
              const u = await resolveSlackUser(id).catch(() => ({
                name: id,
                avatarUrl: undefined,
              }));
              return { name: u.name, avatarUrl: u.avatarUrl };
            }),
          ),
        }
      : undefined;
    // A group mention without its handle: the workspace's groups.
    const groups =
      caller && grantToken && /<!subteam\^[A-Z0-9]+>/.test(String(m.text))
        ? await import("./usergroups").then(({ slackUserGroups }) =>
            slackUserGroups(caller, grantToken),
          )
        : undefined;
    const render = (markup: string) => renderSlackText(markup, emojify, groups);
    // A topic or description may carry links, mentions and emoji.
    const eventLine = event ? await render(event) : undefined;
    // An app's own layout replaces its text, which is only the fallback.
    const blocks = hasLayoutBlocks(m.blocks)
      ? await richBlocks(m.blocks, render)
      : [];
    const attachments = await richAttachments(m.attachments, render);
    // A person's message is rich text: drawn from its blocks, as Slack
    // does, with the text kept for copy, search and notifications.
    const rich =
      !blocks.length && isRichTextOnly(m.blocks)
        ? await richTextOf(m.blocks, m.text)
        : [];
    if (
      !m.text &&
      !files.length &&
      !blocks.length &&
      !attachments.length &&
      !huddle &&
      !joined &&
      !event
    )
      return null;
    const text =
      m.text && !blocks.length && !joined && !event
        ? await renderSlackText(m.text, emojify, groups)
        : "";
    const thread =
      !opts.inThread && (m.reply_count || 0) > 0
        ? {
            replyCount: m.reply_count || 0,
            ...(m.latest_reply ? { latestReply: m.latest_reply } : {}),
            replyUsers: await Promise.all(
              (m.reply_users || []).slice(0, 4).map(async (id: string) => {
                const u = await resolveSlackUser(id).catch(() => ({
                  name: id,
                  avatarUrl: undefined,
                }));
                return { name: u.name, avatarUrl: u.avatarUrl };
              }),
            ),
          }
        : { replyCount: 0 };
    const shared = {
      ts: m.ts,
      text,
      ...thread,
      reactions: await reactionsOf(m),
      ...(files.length ? { files } : {}),
      ...(blocks.length ? { blocks } : {}),
      ...(rich.length ? { rich } : {}),
      ...(attachments.length ? { attachments } : {}),
      ...(m.edited ? { edited: true } : {}),
      ...(Array.isArray(m.pinned_to) && m.pinned_to.length
        ? { pinned: true }
        : {}),
      ...(m.subtype === "thread_broadcast" ? { broadcast: true } : {}),
      ...(huddle ? { huddle } : {}),
      ...(joined ? { joined: true } : {}),
      ...(eventLine ? { event: eventLine } : {}),
    };
    // User-first: app-relayed posts carry BOTH user and bot_id (a person's
    // own message via an app); the person wins, or their posts render as
    // the bot.
    if (m.user) {
      const u = await resolveSlackUser(m.user);
      // The reader's own message: they may edit or delete it.
      const own =
        selfId && m.user === selfId && !joined && !event
          ? { mine: true, source: editableSource(String(m.text || "")) }
          : {};
      return {
        ...shared,
        ...own,
        userId: m.user,
        userName: u.name,
        avatarUrl: u.avatarUrl,
        isBot: false,
      };
    }
    return {
      ...shared,
      userName: m.username || m.bot_profile?.name || personaName(),
      avatarUrl:
        m.icons?.image_72 ||
        m.icons?.image_48 ||
        m.bot_profile?.icons?.image_72,
      isBot: true,
    };
  };
}
