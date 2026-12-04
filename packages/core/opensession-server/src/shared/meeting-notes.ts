/**
 * Meeting notes: what a call left behind, kept where the call happened.
 *
 * A note belongs to an origin, the place its call ran in, written the way a
 * huddle room is keyed: `channel:<id>`, `session:<id>` or `workspace:<id>`.
 * Huddles with notes on write one when the last person leaves
 * (server/huddles-live.ts); the Channels place lists a channel's notes and
 * starts sessions from them. Shared by the server and the web client.
 */

export interface MeetingNoteLine {
  user: string;
  at: number;
  text: string;
}

/** What a list of notes shows: enough to pick one without loading it. */
export interface MeetingNoteSummary {
  id: string;
  origin: string;
  title: string;
  startedAt: number;
  endedAt: number;
  attendees: string[];
  /** The summary's first line, for the list row. */
  gist: string;
  /** Where the call ran, as it was named then: `#design`, a session title. */
  place: string;
  /** Attendees' pictures by name, when the source has them (Slack). Others
   *  are Open Session people, whose pictures the app already knows. */
  avatars?: Record<string, string>;
  /** Set when the notes came from somewhere else: Slack's own huddle notes. */
  source?: MeetingNoteSource;
}

/** Notes another tool wrote, kept here with a link back to the original. */
export interface MeetingNoteSource {
  kind: "slack";
  /** The original: a Slack canvas. */
  url: string;
  /** When the original last changed (ms), so an edit is read again. */
  updated: number;
}

export interface MeetingNote extends MeetingNoteSummary {
  /** The session the call started from, when it started from one. */
  sessionId: string | null;
  /** Markdown: a gist, then Decisions and Action items when there are any. */
  summary: string;
  transcript: MeetingNoteLine[];
}

const ORIGIN = /^(session|workspace|channel):[\w.-]{1,128}$/;

export function isMeetingOrigin(value: string): boolean {
  return ORIGIN.test(value);
}

export const MEETING_NOTE_ID = /^[\w-]{1,64}$/;

/** Split a model-written summary into its `# Title` line and the rest. */
export function splitSummary(markdown: string): {
  title: string | null;
  body: string;
} {
  const text = markdown.trim();
  const match = text.match(/^#{1,3}\s+(.+?)\s*(?:\n|$)/);
  if (!match) return { title: null, body: text };
  const title = match[1]!.replace(/[*_`]/g, "").trim().slice(0, 120);
  return { title: title || null, body: text.slice(match[0].length).trim() };
}

/** The first line worth reading, without its Markdown. */
export function gistOf(markdown: string, max = 200): string {
  for (const raw of markdown.split("\n")) {
    const line = raw.trim();
    if (!line || /^#/.test(line) || isSectionLabel(line)) continue;
    const plain = line
      .replace(/^([-*+]|\d+\.)\s+/, "")
      .replace(/\*\*|__|`/g, "")
      .trim();
    if (plain)
      return plain.length > max ? `${plain.slice(0, max - 1)}…` : plain;
  }
  return "";
}

const SECTION_NAMES = new Set([
  "gist",
  "summary",
  "decisions",
  "action items",
  "next steps",
  "open questions",
]);

/** `**Decisions**`, `Action items:` or a bare `Decisions` on its own line. */
function isSectionLabel(line: string): boolean {
  if (/^(\*\*|__)[^*_]{2,40}(\*\*|__):?$/.test(line)) return true;
  if (/^[A-Z][\w ]{2,40}:$/.test(line)) return true;
  return SECTION_NAMES.has(line.toLowerCase());
}

function sectionName(line: string): string | null {
  const heading = line.match(/^#{1,6}\s+(.+)$/);
  if (heading) return heading[1]!.replace(/[*_:]/g, "").trim().toLowerCase();
  if (isSectionLabel(line))
    return line.replace(/[*_:]/g, "").trim().toLowerCase();
  return null;
}

/** The bullets under the summary's "Action items" section. */
export function actionItems(markdown: string): string[] {
  const items: string[] = [];
  let inside = false;
  for (const raw of markdown.split("\n")) {
    const line = raw.trim();
    if (!line) continue;
    const section = sectionName(line);
    if (section !== null) {
      inside = section === "action items" || section === "next steps";
      continue;
    }
    if (!inside) continue;
    const bullet = line.match(/^([-*+]|\d+\.)\s+(?:\[[ xX]\]\s+)?(.+)$/);
    if (bullet) items.push(bullet[2]!.trim());
  }
  return items;
}

/** The summary without its action items, which a note lists on their own. */
/** A transcript mark like `[3:23]` or `[1:02:10]`, with any run of them
 *  after it (`[1:49], [2:08]`). */
const TIME_MARKS =
  /\s*\[\d{1,2}:\d{2}(?::\d{2})?\](?:,\s*\[\d{1,2}:\d{2}(?::\d{2})?\])*/g;

/** A note's Markdown as it reads in the app: people by name rather than as
 *  @-mentions, which drew a chip in nearly every line, and without the
 *  `[m:ss]` marks that point into a transcript kept somewhere else. */
export function readableNotes(markdown: string): string {
  return markdown
    .replace(/(^|[\s(])@(?=\p{Lu})/gu, "$1")
    .replace(TIME_MARKS, "");
}

export function withoutActionItems(markdown: string): string {
  const kept: string[] = [];
  let inside = false;
  for (const raw of markdown.split("\n")) {
    const section = sectionName(raw.trim());
    if (section !== null)
      inside = section === "action items" || section === "next steps";
    if (!inside) kept.push(raw);
  }
  return kept.join("\n").trim();
}

function when(at: number): string {
  return new Date(at).toISOString().slice(0, 16).replace("T", " ") + " UTC";
}

/** The first prompt of a session started from a note, or from one of its
 *  action items. The summary goes in whole; the transcript does not, since a
 *  long call would crowd out the task. */
export function meetingSessionPrompt(
  note: Pick<MeetingNote, "title" | "startedAt" | "attendees" | "summary">,
  item?: string,
): string {
  return [
    item
      ? `Pick up this action item from a meeting: ${item}`
      : "Work from the notes of this meeting. Start with what needs doing.",
    "",
    `<meeting-notes title="${note.title.replace(/"/g, "'")}" date="${when(note.startedAt)}" people="${note.attendees.join(", ").replace(/"/g, "'")}">`,
    note.summary.trim(),
    "</meeting-notes>",
  ].join("\n");
}
