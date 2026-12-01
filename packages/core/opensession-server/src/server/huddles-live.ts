/**
 * The gateway's one huddle switchboard (huddles.ts), wired to its sockets,
 * the helper model and comment threads. Created on first use, never at
 * import.
 */

import { createHuddles, type HuddleRoomState } from "./huddles";
import {
  gistOf,
  splitSummary,
  type MeetingNote,
} from "../shared/meeting-notes";
import { allClients } from "./ws-hub";

const g = globalThis as { __huddles?: ReturnType<typeof createHuddles> };

export function huddles(): ReturnType<typeof createHuddles> {
  g.__huddles ??= createHuddles({
    clients: () => allClients,
    summarize: summarizeHuddle,
    notifyInvite: (invite) => void notifyInvite(invite),
    schedule: (fn, ms) => void setTimeout(fn, ms),
    now: Date.now,
    newId: () => crypto.randomUUID(),
  });
  return g.__huddles;
}

/** An invite in the invitee's notifications: a banner in a background window
 *  or the desktop app, and a push to their devices. */
async function notifyInvite(invite: {
  to: string;
  from: string;
  roomId: string;
  label: string;
  sessionId: string | null;
}): Promise<void> {
  const { notifyUser, sessionUrl } = await import("./notifications");
  const workspaceId = invite.roomId.startsWith("workspace:")
    ? invite.roomId.slice("workspace:".length)
    : null;
  await notifyUser(invite.to, {
    kind: "huddle",
    subject: invite.sessionId
      ? { type: "session", id: invite.sessionId, title: invite.label }
      : {
          type: "workspace",
          id: workspaceId || invite.roomId,
          title: invite.label,
        },
    reason: `${invite.from} invites you to a huddle`,
    body: "Open it to join.",
    actor: invite.from,
    url: invite.sessionId
      ? sessionUrl(invite.sessionId)
      : invite.roomId.startsWith("channel:")
        ? `/channels/${encodeURIComponent(invite.roomId.slice("channel:".length))}`
        : `/workspace/${encodeURIComponent(workspaceId || "")}`,
    eventKey: `huddle:${invite.roomId}:${invite.from}:${Date.now()}`,
  }).catch((error) =>
    console.warn(
      "[huddles] invite notification failed:",
      error instanceof Error ? error.message : String(error),
    ),
  );
}

function clock(at: number): string {
  return new Date(at).toISOString().slice(11, 16);
}

/** The title a note gets when the model did not write one. */
function fallbackTitle(label: string): string {
  return label.startsWith("#") ? `Huddle in ${label}` : `Huddle with ${label}`;
}

const NOTHING_TRANSCRIBED =
  "Notes were on, but nothing was transcribed. Everyone was muted, the calls were too short, or transcription isn't set up on this server.";

/** Keep a finished call's notes as a meeting note where it ran, and post
 *  them as a team note on the session it began in, if any. */
async function summarizeHuddle(
  room: HuddleRoomState,
  transcript: Array<{ user: string; at: number; text: string }>,
  attendees: string[] = [],
): Promise<void> {
  const endedAt = Date.now();
  const people = [
    ...new Set([...attendees, ...transcript.map((line) => line.user)]),
  ];
  const lines = transcript
    .map((line) => `[${clock(line.at)}] ${line.user}: ${line.text}`)
    .join("\n")
    .slice(-60_000);
  let title: string | null = null;
  let summary = NOTHING_TRANSCRIBED;
  if (transcript.length > 0) {
    const { oneShot } = await import("./one-shot");
    const written = await oneShot(
      [
        `Summarize this voice huddle for the people who were in it and anyone who missed it. Start with a "# " title line of at most six words naming what it was about. Then use short Markdown: a one-line gist, then "Decisions" and "Action items" as bullet lists (name the owner when it is clear). Leave out a section with nothing in it. Do not invent anything that was not said.`,
        "",
        `Huddle: ${room.label}`,
        `People: ${people.join(", ")}`,
        "",
        "Transcript (each person's own microphone, transcribed in chunks; lines marked (in chat) were typed in the huddle's chat):",
        lines,
      ].join("\n"),
      { label: "huddle-summary", timeoutMs: 90_000 },
    );
    const split = splitSummary(written ?? "");
    title = split.title;
    summary =
      split.body ||
      "The summary could not be written. The transcript follows.\n\n" +
        lines.slice(0, 8_000);
  }
  const note: MeetingNote = {
    id: crypto.randomUUID(),
    origin: room.roomId,
    sessionId: room.sessionId,
    title: title || fallbackTitle(room.label),
    startedAt: room.startedAt,
    endedAt,
    attendees: people,
    gist: gistOf(summary),
    place: room.label,
    summary,
    transcript,
  };
  // The session's team note still goes out if the store is down.
  const { saveMeetingNote } = await import("./meeting-notes");
  const saved = await saveMeetingNote(note).then(
    () => true,
    (error) => {
      console.warn(
        "[huddles] meeting note not saved:",
        error instanceof Error ? error.message : String(error),
      );
      return false;
    },
  );
  if (room.sessionId) {
    const { createThread, agentName } =
      await import("./comment-thread-service");
    const minutes = Math.max(
      1,
      Math.round((endedAt - room.startedAt) / 60_000),
    );
    await createThread({
      sessionId: room.sessionId,
      user: agentName(),
      text:
        transcript.length === 0
          ? `**Huddle notes** · ${NOTHING_TRANSCRIBED}`
          : [
              `**Huddle notes** · ${minutes} min · ${people.join(", ")}`,
              "",
              title ? `**${title}**\n\n${summary}` : summary,
            ].join("\n"),
    });
  }
  const channel = room.roomId.startsWith("channel:")
    ? room.roomId.slice("channel:".length)
    : null;
  if (saved && channel) await notifyNotesReady(note, channel, room.label);
}

/** A channel call has no session to post in: tell the people who were in
 *  it that its notes are on the channel's Meetings tab. */
async function notifyNotesReady(
  note: MeetingNote,
  channel: string,
  label: string,
): Promise<void> {
  const { notifyUser } = await import("./notifications");
  await Promise.all(
    note.attendees.map((user) =>
      notifyUser(user, {
        kind: "huddle",
        subject: { type: "workspace", id: note.origin, title: label },
        reason: "Huddle notes are ready",
        body: note.title,
        url: `/channels/${encodeURIComponent(channel)}/meetings/${encodeURIComponent(note.id)}`,
        eventKey: `meeting-note:${note.id}`,
      }).catch(() => null),
    ),
  );
}
