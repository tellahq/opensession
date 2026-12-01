/**
 * Meeting notes HTTP surface (store: src/server/meeting-notes.ts).
 *
 *   GET /api/meeting-notes?origin=channel:<id>   a place's notes, newest first
 *   GET /api/meeting-notes/:id                   one note, transcript included
 *
 * A channel's notes are as private as the channel: the caller must be able
 * to read it in Slack with their own grant. Session and workspace notes
 * follow the session's team notes, which every signed-in teammate reads.
 */

import type { RouteContext } from "./context";
import { getMeetingNote, listMeetingNotes } from "../meeting-notes";
import {
  isMeetingOrigin,
  MEETING_NOTE_ID,
  type MeetingNote,
} from "../../shared/meeting-notes";

const isDemo = () => process.env.OPENSESSION_DEMO === "1";

/** Whether the caller may read notes kept in `origin`. */
async function canRead(ctx: RouteContext, origin: string): Promise<boolean> {
  if (isDemo()) return true;
  const caller = ctx.authUser?.login || ctx.authUser?.name;
  if (!caller) return false;
  if (!origin.startsWith("channel:")) return true;
  const { mcpUserGrantToken } = await import("../mcp-oauth");
  const grantToken = mcpUserGrantToken("slack", caller);
  if (!grantToken) return false;
  const { slackApiGet } = await import("../../agents/slack/slack-api");
  // Slack answers channel_not_found for a private channel you are not in.
  const info = await slackApiGet(
    "conversations.info",
    { channel: origin.slice("channel:".length) },
    grantToken,
  ).catch(() => null);
  return info?.ok === true;
}

export async function handleMeetingNotesRoutes(
  ctx: RouteContext,
): Promise<Response | undefined> {
  const { req, url, path } = ctx;
  if (req.method !== "GET" || !path.startsWith("/api/meeting-notes"))
    return undefined;

  if (path === "/api/meeting-notes") {
    const origin = url.searchParams.get("origin") || "";
    if (!isMeetingOrigin(origin))
      return Response.json({ error: "origin required" }, { status: 400 });
    if (!(await canRead(ctx, origin)))
      return Response.json({ error: "not found" }, { status: 404 });
    const notes = await listMeetingNotes(origin);
    const demo = isDemo() ? demoNotes(origin) : [];
    return Response.json({ notes: [...notes, ...demo] });
  }

  const one = path.match(/^\/api\/meeting-notes\/([^/]+)$/);
  if (!one) return undefined;
  const id = decodeURIComponent(one[1]!);
  if (!MEETING_NOTE_ID.test(id))
    return Response.json({ error: "not found" }, { status: 404 });
  const note =
    (isDemo() ? DEMO_NOTES.find((n) => n.id === id) : undefined) ??
    (await getMeetingNote(id));
  // Unreadable answers like missing, so ids do not leak what exists.
  if (!note || !(await canRead(ctx, note.origin)))
    return Response.json({ error: "not found" }, { status: 404 });
  return Response.json({ note });
}

// The demo instance has no microphones to transcribe: #engineering keeps
// two finished calls so the Meetings tab has something to show.
const DAY = 24 * 60 * 60 * 1000;
const demoStart = (daysAgo: number, hour: number) => {
  const day = new Date(Date.now() - daysAgo * DAY);
  day.setUTCHours(hour, 0, 0, 0);
  return day.getTime();
};

const DEMO_NOTES: MeetingNote[] = [
  {
    id: "demo-meeting-checkout",
    origin: "channel:CDEMO0002",
    sessionId: null,
    title: "Checkout launch plan",
    startedAt: demoStart(0, 9),
    endedAt: demoStart(0, 9) + 24 * 60 * 1000,
    attendees: ["Ada Lovelace", "Grace Hopper", "Linus"],
    gist: "The new checkout ships Friday behind a flag, after the payment retry fix lands.",
    summary: [
      "The new checkout ships Friday behind a flag, after the payment retry fix lands.",
      "",
      "**Decisions**",
      "- Ship behind the `checkout-v2` flag, 10% of traffic first",
      "- Keep the old flow for saved cards until next sprint",
      "",
      "**Action items**",
      "- Ada: fix the double charge on payment retry",
      "- Grace: add a dashboard for checkout errors by step",
      "- Linus: write the rollback runbook",
    ].join("\n"),
    transcript: [
      {
        user: "Ada Lovelace",
        at: demoStart(0, 9) + 60_000,
        text: "Retry still double charges when the bank times out.",
      },
      {
        user: "Grace Hopper",
        at: demoStart(0, 9) + 120_000,
        text: "Then we flag it and start at ten percent.",
      },
    ],
  },
  {
    id: "demo-meeting-oncall",
    origin: "channel:CDEMO0002",
    sessionId: null,
    title: "On-call handover",
    startedAt: demoStart(2, 15),
    endedAt: demoStart(2, 15) + 11 * 60 * 1000,
    attendees: ["Grace Hopper", "Linus"],
    gist: "Quiet week. One noisy alert on the search indexer to tune.",
    summary: [
      "Quiet week. One noisy alert on the search indexer to tune.",
      "",
      "**Action items**",
      "- Linus: raise the indexer lag alert to 10 minutes",
    ].join("\n"),
    transcript: [],
  },
];

function demoNotes(origin: string) {
  return DEMO_NOTES.filter((note) => note.origin === origin).map(
    ({ summary: _summary, transcript: _transcript, sessionId: _s, ...rest }) =>
      rest,
  );
}
