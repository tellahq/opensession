import { clockOptions } from "./time";
import type { TranscriptEntry } from "./types";

/** One line of a thread: a message, or a run of tool calls between two. */
export type ThreadRow =
  | { kind: "message"; entry: TranscriptEntry }
  | { kind: "work"; key: string; calls: TranscriptEntry[] };

export function threadRows(entries: readonly TranscriptEntry[]): ThreadRow[] {
  const rows: ThreadRow[] = [];
  for (const entry of entries) {
    if (entry.type !== "tool_use") {
      rows.push({ kind: "message", entry });
      continue;
    }
    const last = rows.at(-1);
    if (last?.kind === "work") last.calls.push(entry);
    else rows.push({ kind: "work", key: entry.id, calls: [entry] });
  }
  return rows;
}

/** A message's time of day, on the person's clock. */
export function messageClock(ts: string): string {
  const date = new Date(ts);
  if (Number.isNaN(+date)) return "";
  return date.toLocaleTimeString([], {
    hour: "numeric",
    minute: "2-digit",
    ...clockOptions(),
  });
}
