// The composer's # channel links and @here, @channel and @everyone: what to
// suggest while typing them, and the Slack tokens they turn into on send.
import { encodeSlackMentions } from "../../shared/slack-mentions";
import type { Conversation } from "./api/slack-channels";

/** Slack's broadcasts, as the composer offers them under "@". */
export const BROADCASTS = [
  { name: "here", hint: "Notify everyone online here" },
  { name: "channel", hint: "Notify everyone in this channel" },
  { name: "everyone", hint: "Notify everyone in the workspace" },
] as const;

export type Broadcast = (typeof BROADCASTS)[number];

/** The broadcasts a typed "@query" could be, in Slack's order. */
export function broadcastMatches(query: string): Broadcast[] {
  const q = query.toLowerCase();
  if (q.includes(" ")) return [];
  return BROADCASTS.filter((b) => b.name.startsWith(q));
}

/** A "#name" being typed just before the caret: where it starts and what
 *  follows the "#". Slack names hold letters, numbers, "-" and "_". */
export function channelContextAt(
  value: string,
  caret: number,
): { start: number; query: string } | null {
  for (let i = caret - 1; i >= 0 && caret - i <= 81; i--) {
    const ch = value[i]!;
    if (ch === "#") {
      const prev = i > 0 ? value[i - 1] : undefined;
      if (prev && !/[\s([{"']/.test(prev)) return null;
      return { start: i, query: value.slice(i + 1, caret) };
    }
    if (!/[\p{L}\p{N}_-]/u.test(ch)) return null;
  }
  return null;
}

/** Channels whose name holds the query, names that start with it first. */
export function channelMatches(
  conversations: readonly Conversation[],
  query: string,
  limit = 6,
): Conversation[] {
  const q = query.toLowerCase();
  return conversations
    .filter((c) => c.kind === "channel" || c.kind === "private")
    .filter((c) => c.name.toLowerCase().includes(q))
    .sort(
      (a, b) =>
        Number(!a.name.toLowerCase().startsWith(q)) -
          Number(!b.name.toLowerCase().startsWith(q)) ||
        a.name.localeCompare(b.name),
    )
    .slice(0, limit);
}

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/**
 * The text as Slack takes it: picked people as <@id>, @here, @channel and
 * @everyone as <!here> and the like, and "#name" of a channel the reader is
 * in as <#id>. Each matches only as a whole word.
 */
export function encodeComposerText(
  text: string,
  people: ReadonlyMap<string, string>,
  conversations: readonly Conversation[],
): string {
  let out = encodeSlackMentions(text, people).replace(
    /(^|[^\w@<])@(here|channel|everyone)(?![\w-])/g,
    "$1<!$2>",
  );
  const channels = new Map(
    conversations
      .filter((c) => c.kind === "channel" || c.kind === "private")
      .map((c) => [c.name, c.id]),
  );
  if (!channels.size) return out;
  const names = [...channels.keys()].sort((a, b) => b.length - a.length);
  out = out.replace(
    new RegExp(
      `(^|[\\s([{"'])#(${names.map(escape).join("|")})(?![\\p{L}\\p{N}_-])`,
      "gu",
    ),
    (_m, lead: string, name: string) => `${lead}<#${channels.get(name)}>`,
  );
  return out;
}
