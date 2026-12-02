import { afterAll, beforeEach, describe, expect, mock, test } from "bun:test";
import { mkdtempSync, rmSync } from "fs";
import { tmpdir } from "os";
import {
  SessionKernelStore,
  __setSessionKernelStoreForTest,
} from "./session-kernel";

// The catalog mirrors documents to a legacy directory: keep it in scratch.
const root = mkdtempSync(`${tmpdir()}/slack-huddle-notes-test-`);
process.env.OPENSESSION_STATE_DIR = root;
afterAll(() => rmSync(root, { recursive: true, force: true }));

const calls: string[] = [];
const history = {
  ok: true,
  messages: [
    { type: "message", text: "hello" },
    {
      subtype: "huddle_thread",
      files: [
        {
          id: "F1",
          is_huddle_canvas: true,
          huddle_date_start: 1_700_000_000,
          huddle_date_end: 1_700_001_800,
          updated: 1_700_002_000,
          url_private_download: "https://files.slack.com/files-pri/T-F1/canvas",
          permalink: "https://example.slack.com/docs/T/F1",
        },
      ],
    },
  ],
};

mock.module("../agents/slack/slack-api", () => ({
  slackApiGet: async (method: string) => {
    calls.push(method);
    if (method === "conversations.history") return history;
    if (method === "conversations.info")
      return { ok: true, channel: { id: "C1", name: "launches" } };
    return { ok: false, error: "unexpected" };
  },
  resolveSlackUser: async (id: string) => ({
    name: { U1: "Ada", U2: "Grace" }[id] ?? id,
    avatarUrl: id === "U1" ? "https://example.test/ada.png" : undefined,
  }),
}));
mock.module("../agents/slack/conversations", () => ({
  conversationKind: () => "channel",
}));

const CANVAS = `<h1>Huddle AI notes &amp; transcript</h1><p>AI took notes for this huddle from <b>5 PM</b>. <a>@U1</a> and <a>@U2</a> discussed the launch.</p><h2>Attendees</h2><p><a>@U1</a> and <a>@U2</a></p><h2>Summary</h2><ul><li>Launch timing</li></ul><h2>Action items</h2><ul><li><a>@U2</a> write the runbook</li></ul>`;

let downloads = 0;
globalThis.fetch = (async (url: string | URL | Request) => {
  downloads++;
  expect(String(url)).toBe("https://files.slack.com/files-pri/T-F1/canvas");
  return new Response(CANVAS, { headers: { "content-type": "text/html" } });
}) as typeof fetch;

beforeEach(() => {
  __setSessionKernelStoreForTest(new SessionKernelStore(":memory:"));
  calls.length = 0;
  downloads = 0;
});

describe("Slack huddle notes", () => {
  test("a channel's huddle canvas becomes a meeting note there", async () => {
    const { syncChannelHuddleNotes } = await import("./slack-huddle-notes");
    const { getMeetingNote, listMeetingNotes } =
      await import("./meeting-notes");
    await syncChannelHuddleNotes("C1", "xoxp-test", "ada");
    const note = await getMeetingNote("slack-F1");
    expect(note).toMatchObject({
      origin: "channel:C1",
      title: "Launch timing",
      place: "#launches",
      attendees: ["Ada", "Grace"],
      avatars: { Ada: "https://example.test/ada.png" },
      gist: "@Ada and @Grace discussed the launch.",
      startedAt: 1_700_000_000_000,
      endedAt: 1_700_001_800_000,
      source: {
        kind: "slack",
        url: "https://example.slack.com/docs/T/F1",
        updated: 1_700_002_000_000,
      },
    });
    expect(note?.summary).toContain("- @Grace write the runbook");
    expect((await listMeetingNotes("channel:C1")).map((n) => n.id)).toEqual([
      "slack-F1",
    ]);
  });

  test("an unchanged canvas is not downloaded again", async () => {
    const { syncChannelHuddleNotes } = await import("./slack-huddle-notes");
    await syncChannelHuddleNotes("C2", "xoxp-test", "ada");
    expect(downloads).toBe(1);
    // Another person's look at another channel reads history again, but the
    // saved copy is current.
    await syncChannelHuddleNotes("C3", "xoxp-test", "grace");
    expect(downloads).toBe(1);
    expect(calls.filter((c) => c === "conversations.history")).toHaveLength(2);
  });

  test("the same person's channel is read at most once a while", async () => {
    const { syncChannelHuddleNotes } = await import("./slack-huddle-notes");
    await syncChannelHuddleNotes("C4", "xoxp-test", "ada");
    await syncChannelHuddleNotes("C4", "xoxp-test", "ada");
    expect(calls.filter((c) => c === "conversations.history")).toHaveLength(1);
  });
});
