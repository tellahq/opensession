import type { TranscriptIndexEntry } from "@tellahq/opensession-protocol/session";
import { transcript } from "./actor-transcript";
import { prepareEntriesForWire } from "./jsonl-parser";
import { sessionThread, type SessionThread } from "./session-thread";
import { mergedSessionTranscriptAsync, v2TranscriptHasDrift } from "./sessions";
import type { TranscriptEntry, UnifiedSession } from "./types";

/** Rows one range read returns. */
const RANGE_PAGE = 500;
/** Most rows of the latest turn read; a longer turn keeps its end. */
const TURN_MAX = 2_000;

type ThreadSource = Pick<UnifiedSession, "id" | "transcriptPath">;
type ThreadStore = Pick<
  typeof transcript,
  "needsImport" | "getImportInfo" | "readTranscriptIndex" | "readRange"
>;

/**
 * A session as a thread (session-thread.ts) for the Needs you page.
 *
 * The page asks for twenty of these at once, and most sessions on it are
 * long. So the latest exchange is read from the transcript store's outline:
 * the first ask and the rows from your last message on, not every entry of
 * the session hydrated in full. The whole conversation (`all`), and a session
 * the store cannot serve yet, still read the full transcript.
 */
export async function readSessionThread(
  session: ThreadSource,
  { all = false }: { all?: boolean } = {},
): Promise<SessionThread> {
  if (!all) {
    const fast = await latestThreadFromStore(session).catch((error) => {
      console.warn(
        `[session-thread] store read failed for ${session.id}:`,
        error instanceof Error ? error.message : error,
      );
      return null;
    });
    if (fast) return fast;
  }
  return sessionThread(
    prepareEntriesForWire(await mergedSessionTranscriptAsync(session)),
    { all },
  );
}

/** A message the thread counts as one: something a person or agent said. */
function countsAsMessage(entry: TranscriptIndexEntry): boolean {
  return (
    entry.contentLength > 0 &&
    (entry.role === "user" ||
      entry.role === "assistant" ||
      entry.role === "agent_message")
  );
}

/** The latest exchange from the store, or null when it cannot serve it. */
export async function latestThreadFromStore(
  session: ThreadSource,
  store: ThreadStore = transcript,
): Promise<SessionThread | null> {
  const id = session.id;
  if (!id || id.startsWith("plain-")) return null;
  if (await store.needsImport(id)) return null;
  if (await v2TranscriptHasDrift(store, id, session)) return null;
  const outline = (await store.readTranscriptIndex(id)).entries;
  const firstAt = outline.findIndex((entry) => entry.role === "user");
  if (firstAt < 0) return null;
  const lastAt = outline.findLastIndex((entry) => entry.role === "user");
  const first = outline[firstAt]!;
  const lastAsk = outline[lastAt]!;
  // A turn longer than the cap keeps its end, where the answer is, and its
  // ask, read on its own.
  const turnFrom = Math.max(lastAt, outline.length - TURN_MAX);
  const reads: Array<[number, number]> = [];
  if (firstAt < lastAt) reads.push([first.seq, first.seq]);
  if (turnFrom > lastAt) reads.push([lastAsk.seq, lastAsk.seq]);
  reads.push([outline[turnFrom]!.seq, outline[outline.length - 1]!.seq]);
  const entries: TranscriptEntry[] = [];
  for (const [from, to] of reads)
    entries.push(...(await readRange(store, id, from, to)));
  const thread = sessionThread(prepareEntriesForWire(entries));
  // The messages between the first ask and the latest turn were not read;
  // the outline counts them.
  let between = 0;
  for (let i = firstAt + 1; i < lastAt; i++)
    if (countsAsMessage(outline[i]!)) between++;
  return { ...thread, hidden: thread.hidden + between };
}

async function readRange(
  store: ThreadStore,
  sessionId: string,
  from: number,
  to: number,
): Promise<TranscriptEntry[]> {
  const out: TranscriptEntry[] = [];
  let after = from - 1;
  for (;;) {
    const page = await store.readRange(sessionId, from, to, after, RANGE_PAGE);
    out.push(...page.entries);
    if (page.complete || page.coveredThroughSeq <= after) return out;
    after = page.coveredThroughSeq;
  }
}
