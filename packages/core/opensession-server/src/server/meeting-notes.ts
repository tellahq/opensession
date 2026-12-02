/**
 * Meeting notes store (shared/meeting-notes.ts has the shape). Notes live in
 * the central catalog: `n:<id>` holds a note, `o:<origin>` the newest-first
 * list of summaries for one place, so a channel's notes are one read, and
 * `all` the newest across every place, for the Meetings page.
 */

import { catalogDocuments } from "./catalog-documents";
import type { MeetingNote, MeetingNoteSummary } from "../shared/meeting-notes";

export const MEETING_NOTES_NAMESPACE = "meeting-notes";
/** Notes a place's list keeps; older ones stay readable by id. */
export const MAX_NOTES_PER_ORIGIN = 200;
/** Notes the Meetings page lists across every place. */
export const MAX_NOTES_ALL = 500;
const ALL_KEY = "all";

const noteKey = (id: string) => `n:${id}`;
const originKey = (origin: string) => `o:${origin}`;

const documents = () => catalogDocuments(MEETING_NOTES_NAMESPACE);

export function summaryOf(note: MeetingNote): MeetingNoteSummary {
  return {
    id: note.id,
    origin: note.origin,
    title: note.title,
    startedAt: note.startedAt,
    endedAt: note.endedAt,
    attendees: note.attendees,
    gist: note.gist,
    place: note.place,
    ...(note.avatars ? { avatars: note.avatars } : {}),
    ...(note.source ? { source: note.source } : {}),
  };
}

function summaries(value: unknown): MeetingNoteSummary[] {
  const list = (value as { notes?: unknown } | null)?.notes;
  return Array.isArray(list) ? (list as MeetingNoteSummary[]) : [];
}

/** Room left under the catalog's per-document bound. */
const MAX_NOTE_BYTES = 3 * 1024 * 1024;

/** A long call's transcript keeps its latest lines when the note is too big
 *  for one document; the summary was already written from all of it. */
export function fitNote(note: MeetingNote): MeetingNote {
  let transcript = note.transcript;
  while (
    transcript.length &&
    Buffer.byteLength(JSON.stringify({ ...note, transcript })) > MAX_NOTE_BYTES
  )
    transcript = transcript.slice(Math.ceil(transcript.length / 4));
  return transcript === note.transcript ? note : { ...note, transcript };
}

/** Keep a note and list it first in its place. */
export async function saveMeetingNote(note: MeetingNote): Promise<void> {
  await documents().set(noteKey(note.id), fitNote(note));
  const listed = (current: unknown, max: number) => ({
    notes: [
      summaryOf(note),
      ...summaries(current).filter((n) => n.id !== note.id),
    ]
      .sort((a, b) => b.startedAt - a.startedAt)
      .slice(0, max),
  });
  await documents().update(originKey(note.origin), (current) =>
    listed(current, MAX_NOTES_PER_ORIGIN),
  );
  await documents().update(ALL_KEY, (current) =>
    listed(current, MAX_NOTES_ALL),
  );
}

/** The newest notes across every place, before any visibility filter. */
export async function listAllMeetingNotes(): Promise<MeetingNoteSummary[]> {
  return summaries(await documents().get(ALL_KEY));
}

export async function listMeetingNotes(
  origin: string,
): Promise<MeetingNoteSummary[]> {
  return summaries(await documents().get(originKey(origin)));
}

export async function getMeetingNote(id: string): Promise<MeetingNote | null> {
  return ((await documents().get(noteKey(id))) as MeetingNote | null) ?? null;
}
