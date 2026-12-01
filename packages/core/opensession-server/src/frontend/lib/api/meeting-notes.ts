import type {
  MeetingNote,
  MeetingNoteSummary,
} from "../../../shared/meeting-notes";
import { request } from "./request";

// Notes from calls (server/routes/meeting-notes.ts).

export function fetchMeetingNotes(
  origin: string,
): Promise<{ notes: MeetingNoteSummary[] }> {
  return request(`/meeting-notes?origin=${encodeURIComponent(origin)}`, {
    label: "Couldn't load meeting notes",
  });
}

export function fetchMeetingNote(id: string): Promise<{ note: MeetingNote }> {
  return request(`/meeting-notes/${encodeURIComponent(id)}`, {
    label: "Couldn't load this meeting",
  });
}
