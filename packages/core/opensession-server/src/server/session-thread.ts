import type { TranscriptEntry } from "./types";

/**
 * A session read as a thread, for the Needs you page: the ask that started
 * it, how many messages sit between that and now, and the latest turn in
 * full (your last message, the tool calls it led to, the answer).
 *
 * Only what a thread shows travels: messages and tool calls. Tool results,
 * reasoning and system lines stay behind, and a tool call's input is cut to
 * the short fields the client names it by (a path, a command), so a page of
 * twenty threads does not carry twenty transcripts.
 */
export interface SessionThread {
  first: TranscriptEntry | null;
  /** Messages between `first` and `entries`, not sent. */
  hidden: number;
  entries: TranscriptEntry[];
}

/** Longest string a tool input keeps: a path or a command, not a file body. */
const INPUT_STRING_MAX = 240;
/** Longest message kept whole; the session holds the rest. */
const MESSAGE_MAX = 12_000;
/** The whole thread, when asked for, stops at this many entries. */
const ALL_MAX = 400;

function isMessage(entry: TranscriptEntry): boolean {
  if (entry.notice || entry.turnBoundary || entry.isReasoning) return false;
  if (entry.type !== "user" && entry.type !== "assistant") return false;
  return entry.content.trim().length > 0 || !!entry.images?.length;
}

/** A real message from the person, not an injected notice. */
function isAsk(entry: TranscriptEntry): boolean {
  return entry.type === "user" && isMessage(entry);
}

function shortInput(input: unknown): unknown {
  if (!input || typeof input !== "object" || Array.isArray(input)) return input;
  const out: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(input)) {
    if (typeof value === "string")
      out[key] =
        value.length > INPUT_STRING_MAX
          ? `${value.slice(0, INPUT_STRING_MAX)}…`
          : value;
    else if (typeof value !== "object" || value === null) out[key] = value;
  }
  return out;
}

function slim(entry: TranscriptEntry): TranscriptEntry {
  if (entry.type === "tool_use")
    return {
      id: entry.id,
      type: entry.type,
      content: "",
      timestamp: entry.timestamp,
      toolName: entry.toolName,
      toolInput: shortInput(entry.toolInput),
      toolUseId: entry.toolUseId,
      ...(entry.presentation ? { presentation: entry.presentation } : {}),
    };
  const clamped = entry.content.length > MESSAGE_MAX;
  return {
    id: entry.id,
    type: entry.type,
    content: clamped ? entry.content.slice(0, MESSAGE_MAX) : entry.content,
    timestamp: entry.timestamp,
    ...(clamped
      ? { contentClamped: true, contentLength: entry.content.length }
      : {}),
    ...(entry.model ? { model: entry.model } : {}),
    ...(entry.images?.length ? { images: entry.images } : {}),
    ...(entry.sender ? { sender: entry.sender } : {}),
  };
}

function shown(entry: TranscriptEntry): boolean {
  return isMessage(entry) || entry.type === "tool_use";
}

export function sessionThread(
  entries: readonly TranscriptEntry[],
  { all = false }: { all?: boolean } = {},
): SessionThread {
  const firstAt = entries.findIndex(isAsk);
  if (firstAt < 0)
    return { first: null, hidden: 0, entries: entries.filter(shown).map(slim) };
  const first = slim(entries[firstAt]!);
  const rest = entries.slice(firstAt + 1);
  if (all) {
    const kept = rest.filter(shown);
    const tail = kept.slice(-ALL_MAX);
    const dropped = kept.slice(0, kept.length - tail.length);
    return {
      first,
      hidden: dropped.filter(isMessage).length,
      entries: tail.map(slim),
    };
  }
  // The latest turn starts at your last message; when that is the first ask
  // itself, everything after it is the latest turn.
  const lastAsk = rest.findLastIndex(isAsk);
  const between = lastAsk < 0 ? [] : rest.slice(0, lastAsk);
  const latest = lastAsk < 0 ? rest : rest.slice(lastAsk);
  // Inside the turn, what the agent said on the way is part of its work;
  // only its last word is a message.
  const answerAt = latest.findLastIndex(
    (entry) => entry.type === "assistant" && isMessage(entry),
  );
  return {
    first,
    hidden: between.filter(isMessage).length,
    entries: latest
      .filter((entry, i) => entry.type !== "assistant" || i === answerAt)
      .filter(shown)
      .map(slim),
  };
}
