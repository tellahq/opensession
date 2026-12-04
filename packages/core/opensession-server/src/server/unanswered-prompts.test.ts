import { describe, expect, test } from "bun:test";
import type { TranscriptEntry } from "@tellahq/opensession-protocol/session";
import { entryAttachments, unansweredPromptsNote } from "./unanswered-prompts";

const opening: TranscriptEntry = {
  id: "open-1",
  type: "user",
  content: "Investigate the double-click bug",
  timestamp: "2026-01-01T00:00:00.000Z",
  videos: [`/media?path=${encodeURIComponent("/uploads/s/abc-Clip 1.mp4")}`],
  images: ["data:image/png;base64,AAAA"],
  files: [{ name: "notes.pdf", path: "/uploads/s/def-notes.pdf" }],
};

describe("entryAttachments", () => {
  test("reads file chips and local media back to paths, skipping inline images", () => {
    expect(entryAttachments(opening)).toEqual([
      { name: "notes.pdf", path: "/uploads/s/def-notes.pdf" },
      { name: "abc-Clip 1.mp4", path: "/uploads/s/abc-Clip 1.mp4" },
    ]);
  });
});

describe("unansweredPromptsNote", () => {
  test("carries the message and the paths still on disk", async () => {
    const note = await unansweredPromptsNote([opening], {
      exists: async (path) => path.endsWith(".mp4"),
      slackThread: true,
    });
    expect(note).toContain("never reached an agent");
    expect(note).toContain("Investigate the double-click bug");
    expect(note).toContain("- abc-Clip 1.mp4: /uploads/s/abc-Clip 1.mp4");
    expect(note).toContain("- notes.pdf: no longer on disk");
    expect(note).toContain("slack_download_file");
  });

  test("only points at Slack for a session from a Slack thread with a file missing", async () => {
    const note = await unansweredPromptsNote([opening], {
      exists: async () => true,
      slackThread: true,
    });
    expect(note).not.toContain("slack_download_file");
    const notSlack = await unansweredPromptsNote([opening], {
      exists: async () => false,
    });
    expect(notSlack).not.toContain("slack_download_file");
  });

  test("is empty when nothing was left unanswered", async () => {
    expect(await unansweredPromptsNote([])).toBe("");
    expect(
      await unansweredPromptsNote([
        { ...opening, content: " ", videos: [], files: [] },
      ]),
    ).toBe("");
  });
});
