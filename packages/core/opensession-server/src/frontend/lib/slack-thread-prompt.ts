/**
 * A Slack mention reaches its session as one prompt: who asked, the thread it
 * was asked in between `---` rules, the request itself, and the attachment
 * note the agent reads (agents/slack/handlers.ts, slack-api.ts). The bubble
 * shows that as a thread card over the request instead of the raw paste.
 */

export interface SlackThreadMessage {
  author: string;
  text: string;
  /** Names of the files that came with the message. */
  files: string[];
}

export interface SlackThreadPrompt {
  /** Who tagged the agent. */
  asker: string;
  messages: SlackThreadMessage[];
  /** What the person asked for, the bubble's own text. */
  request: string;
}

const INTRO_RE =
  /^(.{1,80}) asked in a Slack thread:\s*\n+---\s*\n([\s\S]*?)\n---\s*\n+([\s\S]*)$/;

/** The ask-mode instruction the router appends: for the agent, not a person. */
const ASK_NOTE_RE =
  /\n*Investigate and answer the question\. Do not change repository code unless asked\.[^\n]*$/;

/** "Attached files:" and its "- name (type) — status" lines, at the end. */
const ATTACHED_NOTE_RE =
  /\n*Attached files:\n(?:- [^\n]+ \([^\n)]*\) — [^\n]+(?:\n|$))+\s*$/;

/**
 * The reply-delivery note a Slack turn ends with (SLACK_SESSION_NOTE in
 * agents/slack/session-reply.ts), after the notes above.
 */
const SESSION_NOTE_RE =
  /\n*This turn came from Slack\. Your final reply is delivered to that thread automatically;[\s\S]*$/;

/** The uploads note the server adds when it stages files on disk. */
const UPLOADS_NOTE_RE =
  /\n*\[The user attached \d+ file\(s\), saved to disk — read them with your file tools if relevant:\n[\s\S]*?\n\]\s*$/;

const FILE_MARK_RE = /\s*\[attached: ([^\]\n]+)\]/g;

/** One `**Name**: text` (or unresolved `[U123]: text`) message per block. */
const MESSAGE_RE = /^(?:\*\*([^*\n]{1,80})\*\*|\[([A-Z0-9]{2,20})\]):\s?/;

/** Drop the plumbing a Slack delivery appends to any message. */
export function stripSlackDeliveryNotes(text: string): string {
  return text
    .trimEnd()
    .replace(SESSION_NOTE_RE, "")
    .replace(UPLOADS_NOTE_RE, "")
    .replace(ATTACHED_NOTE_RE, "")
    .replace(ASK_NOTE_RE, "")
    .trimEnd();
}

function parseMessages(context: string): SlackThreadMessage[] {
  const messages: SlackThreadMessage[] = [];
  for (const block of context.split(/\n{2,}/)) {
    const trimmed = block.trim();
    if (!trimmed) continue;
    const head = trimmed.match(MESSAGE_RE);
    if (!head) {
      // A message's own blank lines: the paragraph belongs to the last one.
      const last = messages.at(-1);
      if (last) last.text = `${last.text}\n\n${trimmed}`;
      else messages.push({ author: "", text: trimmed, files: [] });
      continue;
    }
    messages.push({
      author: head[1] ?? head[2] ?? "",
      text: trimmed.slice(head[0].length),
      files: [],
    });
  }
  for (const message of messages) {
    message.text = message.text
      .replace(FILE_MARK_RE, (_match, names: string) => {
        message.files.push(
          ...names
            .split(", ")
            .map((name) => name.trim())
            .filter(Boolean),
        );
        return "";
      })
      .trim();
  }
  return messages;
}

/** The words of a message without its mentions, to compare with the request. */
function bare(text: string): string {
  return text
    .replace(/\*\*@[^*]+\*\*|@\S+/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();
}

export function parseSlackThreadPrompt(
  content: string,
): SlackThreadPrompt | null {
  const match = stripSlackDeliveryNotes(content).match(INTRO_RE);
  if (!match) return null;
  const asker = match[1]!.trim();
  const request = match[3]!.trim();
  const messages = parseMessages(match[2]!);
  if (!messages.length) return null;
  // The thread ends with the mention itself, which the bubble already says.
  const last = messages.at(-1)!;
  if (
    messages.length > 1 &&
    last.author === asker &&
    !last.files.length &&
    bare(last.text) === bare(request)
  )
    messages.pop();
  return { asker, messages, request };
}

/** The Slack thread a session was started from, when it was. */
export function sessionSlackThread(
  session:
    | {
        slackOrigin?: { channel: string; threadTs: string };
        slackThread?: { channel: string; threadTs: string };
      }
    | null
    | undefined,
): { channel: string; threadTs: string } | null {
  const origin = session?.slackOrigin ?? session?.slackThread;
  return origin?.channel && origin.threadTs
    ? { channel: origin.channel, threadTs: origin.threadTs }
    : null;
}

/** Videos by the thread file they are, and the ones no message posted. */
export interface ThreadVideos {
  placed: Record<string, string>;
  rest: string[];
}

/** A file name reduced to what survives the server's renaming on disk. */
function fileKey(name: string): string {
  return name.toLowerCase().replace(/[^a-z0-9]/g, "");
}

/**
 * Hand each video the person's message carries to the thread message that
 * posted it, so it plays where it was shared. Matched by file name: the
 * staged copy's name ends in the posted one, give or take the characters the
 * server replaces. Videos no message claims stay where they were.
 */
export function placeThreadVideos(
  thread: SlackThreadPrompt,
  videos: readonly string[] | undefined,
): ThreadVideos {
  const placed: Record<string, string> = {};
  const rest: string[] = [];
  const names = thread.messages.flatMap((message) => message.files);
  for (const src of videos ?? []) {
    let path = src;
    try {
      path = new URL(src, "http://x").searchParams.get("path") ?? src;
    } catch {
      // Not a URL: match on the string itself.
    }
    const base = fileKey(path.split("/").pop() ?? "");
    const name = names.find(
      (candidate) =>
        !placed[candidate] &&
        fileKey(candidate) &&
        base.endsWith(fileKey(candidate)),
    );
    if (name) placed[name] = src;
    else rest.push(src);
  }
  return { placed, rest };
}
