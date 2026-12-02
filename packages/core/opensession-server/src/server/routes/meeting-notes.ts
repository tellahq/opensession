/**
 * Meeting notes HTTP surface (store: src/server/meeting-notes.ts).
 *
 *   GET /api/meeting-notes?origin=channel:<id>   a place's notes, newest first
 *   GET /api/meeting-notes                       every note the caller may read
 *   GET /api/meeting-notes/:id                   one note, transcript included
 *
 * A channel's notes are as private as the channel: the caller must be able
 * to read it in Slack with their own grant. Session and workspace notes
 * follow the session's team notes, which every signed-in teammate reads.
 */

import type { RouteContext } from "./context";
import {
  getMeetingNote,
  listAllMeetingNotes,
  listMeetingNotes,
} from "../meeting-notes";
import {
  isMeetingOrigin,
  MEETING_NOTE_ID,
  type MeetingNote,
} from "../../shared/meeting-notes";

const isDemo = () => process.env.OPENSESSION_DEMO === "1";

/** Who may read which channel, briefly, so the Meetings page asks Slack once
 *  per channel rather than once per note and per visit. */
const READ_TTL_MS = 5 * 60_000;
const readable = new Map<string, { ok: boolean; at: number }>();

/** Whether the caller may read notes kept in `origin`. */
async function canRead(ctx: RouteContext, origin: string): Promise<boolean> {
  if (isDemo()) return true;
  const caller = ctx.authUser?.login || ctx.authUser?.name;
  if (!caller) return false;
  if (!origin.startsWith("channel:")) return true;
  const key = `${caller}\u0000${origin}`;
  const known = readable.get(key);
  if (known && Date.now() - known.at < READ_TTL_MS) return known.ok;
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
  // An outage is not an answer: ask again next time.
  if (info) {
    if (readable.size > 2_000) readable.clear();
    readable.set(key, { ok: info.ok === true, at: Date.now() });
  }
  return info?.ok === true;
}

/** Every note the caller may read, newest first. */
async function visibleNotes(ctx: RouteContext) {
  const notes = [
    ...(await listAllMeetingNotes()),
    ...(isDemo() ? demoNotes() : []),
  ].sort((a, b) => b.startedAt - a.startedAt);
  const origins = [...new Set(notes.map((note) => note.origin))];
  const allowed = new Set<string>();
  // A handful of Slack checks at a time, cached above.
  for (let i = 0; i < origins.length; i += 8) {
    const batch = origins.slice(i, i + 8);
    const answers = await Promise.all(batch.map((o) => canRead(ctx, o)));
    batch.forEach((origin, index) => answers[index] && allowed.add(origin));
  }
  return notes.filter((note) => allowed.has(note.origin));
}

/** Longest a list waits for Slack's notes before answering with what is
 *  already kept; the import goes on, and the next look shows the rest. */
const SLACK_SYNC_WAIT_MS = 6_000;

/** Bring in Slack's own huddle notes the caller can see: one channel's, or
 *  their recent ones from everywhere. Never in the demo, never failing. */
async function syncSlackNotes(
  ctx: RouteContext,
  channelId?: string,
): Promise<void> {
  if (isDemo()) return;
  const caller = ctx.authUser?.login || ctx.authUser?.name;
  if (!caller) return;
  const { mcpUserGrantToken } = await import("../mcp-oauth");
  const token = mcpUserGrantToken("slack", caller);
  if (!token) return;
  const { syncChannelHuddleNotes, syncRecentHuddleNotes } =
    await import("../slack-huddle-notes");
  const sync = channelId
    ? syncChannelHuddleNotes(channelId, token, caller)
    : syncRecentHuddleNotes(token, caller);
  await Promise.race([
    sync,
    new Promise((resolve) => setTimeout(resolve, SLACK_SYNC_WAIT_MS)),
  ]);
}

export async function handleMeetingNotesRoutes(
  ctx: RouteContext,
): Promise<Response | undefined> {
  const { req, url, path } = ctx;
  if (req.method !== "GET" || !path.startsWith("/api/meeting-notes"))
    return undefined;

  if (path === "/api/meeting-notes") {
    if (!url.searchParams.has("origin")) {
      await syncSlackNotes(ctx);
      return Response.json({ notes: await visibleNotes(ctx) });
    }
    const origin = url.searchParams.get("origin") || "";
    if (!isMeetingOrigin(origin))
      return Response.json({ error: "origin required" }, { status: 400 });
    if (!(await canRead(ctx, origin)))
      return Response.json({ error: "not found" }, { status: 404 });
    if (origin.startsWith("channel:"))
      await syncSlackNotes(ctx, origin.slice("channel:".length));
    const notes = await listMeetingNotes(origin);
    const demo = isDemo()
      ? demoNotes().filter((note) => note.origin === origin)
      : [];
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
    place: "#engineering",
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
    place: "#engineering",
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
  {
    id: "demo-meeting-onboarding",
    origin: "channel:CDEMO0001",
    sessionId: null,
    title: "Onboarding flow crit",
    place: "#design",
    startedAt: demoStart(1, 14),
    endedAt: demoStart(1, 14) + 32 * 60 * 1000,
    attendees: ["Ada Lovelace", "Alan Turing"],
    gist: "Step two drops the avatar upload; the welcome screen keeps one button.",
    summary: [
      "Step two drops the avatar upload; the welcome screen keeps one button.",
      "",
      "**Decisions**",
      "- Avatar upload moves to settings",
      "",
      "**Action items**",
      "- Alan: fix the Safari skip on step two",
      "- Ada: update the onboarding mocks",
    ].join("\n"),
    transcript: [],
  },
  {
    id: "demo-meeting-slack-roadmap",
    origin: "channel:CDEMO0002",
    sessionId: null,
    title: "Q1 roadmap and pricing",
    place: "#engineering",
    startedAt: demoStart(3, 16),
    endedAt: demoStart(3, 16) + 29 * 60 * 1000,
    attendees: ["Ada Lovelace", "Linus"],
    gist: "@Ada Lovelace and @Linus discussed the Q1 roadmap, pricing tiers and the search rewrite.",
    summary: [
      "@Ada Lovelace and @Linus discussed the Q1 roadmap, pricing tiers and the search rewrite.",
      "",
      "**Summary**",
      "- Q1 roadmap and pricing",
      "  - @Ada Lovelace wants usage-based pricing live before March [2:14]",
      "  - @Linus estimates the search rewrite at six weeks [9:40]",
      "- Team pricing tier",
      "",
      "**Action items**",
      "- @Linus write the search rewrite plan [21:05]",
      "- @Ada Lovelace draft the new pricing page [24:30]",
    ].join("\n"),
    transcript: [],
    source: {
      kind: "slack",
      url: "https://example.slack.com/docs/T000/F000",
      updated: demoStart(3, 17),
    },
  },
];

function demoNotes() {
  return DEMO_NOTES.map(
    ({ summary: _summary, transcript: _transcript, sessionId: _s, ...rest }) =>
      rest,
  );
}
