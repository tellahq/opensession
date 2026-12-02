/**
 * The roadmap's note for a turn's prompt (see roadmapContextNote in
 * src/shared/roadmap.ts): the direction and the Now and Next initiatives.
 *
 * A session gets it on its first turn and again only when it changed, not on
 * every turn: it stays in the conversation the model already holds, and a
 * plan rarely changes mid-session. The record of what each session last saw
 * is in memory and bounded, so a restart sends it once more.
 */
import { roadmapContextNote } from "../shared/roadmap";
import { getRoadmap } from "./roadmap";

const MAX_SESSIONS = 2_000;
const lastSeen = new Map<string, string>();

export async function roadmapNoteForTurn(sessionId: string): Promise<string> {
  let note: string;
  try {
    note = roadmapContextNote(await getRoadmap());
  } catch {
    return "";
  }
  if (!note) return "";
  const digest = Bun.hash(note).toString(36);
  if (lastSeen.get(sessionId) === digest) return "";
  lastSeen.delete(sessionId);
  lastSeen.set(sessionId, digest);
  if (lastSeen.size > MAX_SESSIONS) {
    const oldest = lastSeen.keys().next().value;
    if (oldest !== undefined) lastSeen.delete(oldest);
  }
  return note;
}

/** Test seam. */
export function __resetRoadmapNotesForTest(): void {
  lastSeen.clear();
}
