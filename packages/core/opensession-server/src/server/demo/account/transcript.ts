/**
 * Turns a demo session's transcript into the lines a live run writes, with
 * times that end when the session says it last did something.
 */

import {
  transcriptLineAskRecord,
  transcriptLineAssistantText,
  transcriptLineCompactionSummary,
  transcriptLineToolResult,
  transcriptLineToolUse,
  transcriptLineUser,
  transcriptLineYouShouldKnow,
} from "../../transcript-persistence";
import { youShouldKnowRecordContent } from "@tellahq/opensession-protocol/notices";
import type { DemoEntry, DemoSession } from "./dataset";

type JsonlLine = Record<string, unknown>;

/** How long one entry took, in seconds, when the dataset does not say. */
function secondsFor(entry: DemoEntry): number {
  if (entry.seconds !== undefined) return entry.seconds;
  if ("user" in entry) return 45;
  if ("tool" in entry) return 14;
  return 10;
}

/** When each entry was written, in milliseconds since the epoch. An entry's
 *  own `ago` pins it; the ones before it count back from there. */
export function demoEntryTimes(
  session: Pick<DemoSession, "ago" | "transcript">,
  now: number,
): number[] {
  const times: number[] = [];
  let at = now - session.ago * 60_000;
  for (let i = session.transcript.length - 1; i >= 0; i--) {
    const entry = session.transcript[i]!;
    if (entry.ago !== undefined) at = now - entry.ago * 60_000;
    times[i] = at;
    at -= secondsFor(entry) * 1000;
  }
  return times;
}

export function demoTranscriptLines(
  session: DemoSession,
  opts: { now: number; model: string; images: Map<string, string> },
): JsonlLine[] {
  const times = demoEntryTimes(session, opts.now);
  return session.transcript.flatMap((entry, index): JsonlLine[] => {
    const id = `demo-${session.id}-${index}`;
    const ts = new Date(times[index]!).toISOString();
    if ("user" in entry) {
      // The server credits a message to someone other than the session's
      // owner with this prefix, so the seeded ones carry it too.
      const text =
        entry.by && entry.by !== session.by
          ? `[${entry.by}] ${entry.user}`
          : entry.user;
      const images = (entry.images ?? []).flatMap((path) => {
        const data = opts.images.get(path);
        return data ? [{ mediaType: "image/png", data }] : [];
      });
      return [transcriptLineUser(text, id, ts, images)];
    }
    if ("text" in entry)
      return [transcriptLineAssistantText(entry.text, id, ts, opts.model)];
    if ("tool" in entry) {
      const done = new Date(
        times[index]! + Math.min(secondsFor(entry), 10) * 800,
      ).toISOString();
      return [
        transcriptLineToolUse(id, entry.tool, entry.input, ts),
        transcriptLineToolResult(id, entry.output ?? "", entry.error, done),
      ];
    }
    if ("know" in entry)
      return [
        transcriptLineYouShouldKnow(
          youShouldKnowRecordContent("Heads up", entry.know, entry.detail),
          id,
          ts,
        ),
      ];
    if ("asked" in entry)
      return [
        transcriptLineAskRecord(
          `**${entry.asked.question}**\n\n${entry.answer}`,
          {
            version: 1,
            questions: [{ ...entry.asked, answer: entry.answer }],
          },
          id,
          ts,
        ),
      ];
    return [transcriptLineCompactionSummary(entry.compacted, id, ts)];
  });
}
