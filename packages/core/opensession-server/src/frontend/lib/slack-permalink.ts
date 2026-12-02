// A Slack link to a conversation or a message in it, as Slack copies them:
// https://acme.slack.com/archives/C123/p1700000000123456, with
// ?thread_ts=...&cid=... for a reply. Channels opens these itself.

export interface SlackPermalink {
  channelId: string;
  /** The message linked to, when the link is to one. */
  ts?: string;
  /** The thread it sits in, when it is a reply. */
  thread?: string;
}

const PATH = /^\/archives\/([CDG][A-Z0-9]+)(?:\/p(\d{10})(\d{6}))?\/?$/;

export function parseSlackPermalink(href: string): SlackPermalink | undefined {
  let url: URL;
  try {
    url = new URL(href);
  } catch {
    return undefined;
  }
  if (url.protocol !== "https:") return undefined;
  if (url.hostname !== "slack.com" && !url.hostname.endsWith(".slack.com"))
    return undefined;
  const match = PATH.exec(url.pathname);
  if (!match) return undefined;
  const channelId = match[1]!;
  if (!match[2]) return { channelId };
  const ts = `${match[2]}.${match[3]}`;
  const threadTs = url.searchParams.get("thread_ts");
  const thread =
    threadTs && /^\d+\.\d+$/.test(threadTs) && threadTs !== ts
      ? threadTs
      : undefined;
  return thread ? { channelId, ts, thread } : { channelId, ts };
}
