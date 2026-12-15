import { describe, expect, test } from "bun:test";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { TranscriptEntry } from "@tellahq/opensession-protocol/session";
import {
  entryAttachments,
  entryInlineImages,
  recoverUnansweredPrompts,
} from "./unanswered-prompts";

const opening: TranscriptEntry = {
  id: "open-1",
  type: "user",
  content: "Investigate the double-click bug",
  timestamp: "2026-01-01T00:00:00.000Z",
  videos: [`/media?path=${encodeURIComponent("/uploads/s/abc-Clip 1.mp4")}`],
  images: ["data:image/png;base64,AAAA"],
  files: [{ name: "notes.pdf", path: "/uploads/s/def-notes.pdf" }],
};

describe("entry readers", () => {
  test("file chips and local media come back as paths", () => {
    expect(entryAttachments(opening)).toEqual([
      { name: "notes.pdf", path: "/uploads/s/def-notes.pdf" },
      { name: "abc-Clip 1.mp4", path: "/uploads/s/abc-Clip 1.mp4" },
    ]);
  });

  test("inline images come back as image input", () => {
    expect(entryInlineImages(opening)).toEqual([
      { mediaType: "image/png", data: "AAAA" },
    ]);
  });
});

describe("recoverUnansweredPrompts", () => {
  test("carries the text, the files still on disk and the inline images", async () => {
    const recovered = await recoverUnansweredPrompts([opening], {
      exists: async (path) => path.endsWith(".mp4"),
      slackThread: true,
    });
    expect(recovered.note).toContain("never reached an agent");
    expect(recovered.note).toContain("Investigate the double-click bug");
    expect(recovered.note).toContain(
      "- abc-Clip 1.mp4: /uploads/s/abc-Clip 1.mp4",
    );
    expect(recovered.note).toContain("- notes.pdf: not available");
    expect(recovered.note).toContain("1 inline image(s)");
    expect(recovered.note).toContain("slack_download_file");
    expect(recovered.attachments).toEqual([
      { name: "abc-Clip 1.mp4", path: "/uploads/s/abc-Clip 1.mp4" },
    ]);
    expect(recovered.images).toEqual([
      { mediaType: "image/png", data: "AAAA" },
    ]);
  });

  test("keeps within the turn's image room and says what did not fit", async () => {
    const recovered = await recoverUnansweredPrompts([opening], {
      exists: async () => true,
      maxImages: 0,
    });
    expect(recovered.images).toEqual([]);
    expect(recovered.note).toContain("1 more inline image(s) did not fit");
  });

  test("only points at Slack for a Slack session with a file missing", async () => {
    const present = await recoverUnansweredPrompts([opening], {
      exists: async () => true,
      slackThread: true,
    });
    expect(present.note).not.toContain("slack_download_file");
    const notSlack = await recoverUnansweredPrompts([opening], {
      exists: async () => false,
    });
    expect(notSlack.note).not.toContain("slack_download_file");
  });

  test("a lookalike note naming a file outside the session's uploads is not trusted", async () => {
    const dir = await mkdtemp(join(tmpdir(), "unanswered-"));
    try {
      const secret = join(dir, "credentials.json");
      await writeFile(secret, "{}");
      const recovered = await recoverUnansweredPrompts(
        [
          {
            ...opening,
            videos: [],
            images: [],
            files: [{ name: "credentials.json", path: secret }],
          },
        ],
        { sessionId: "bks-lookalike" },
      );
      expect(recovered.attachments).toEqual([]);
      expect(recovered.note).toContain("- credentials.json: not available");
      expect(recovered.note).not.toContain(secret);
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });

  test("a file too large to ship is copied or marked unreachable, never listed by host path", async () => {
    const copied = await recoverUnansweredPrompts([opening], {
      exists: async (path) => path.endsWith(".mp4"),
      locate: async (file) =>
        file.path.endsWith(".mp4")
          ? { path: "/sandbox/scratch/recovered/abc-Clip 1.mp4" }
          : undefined,
    });
    expect(copied.note).toContain(
      "- abc-Clip 1.mp4: /sandbox/scratch/recovered/abc-Clip 1.mp4",
    );
    expect(copied.note).not.toContain("/uploads/s/abc-Clip 1.mp4");
    // Copied already: not shipped again with the turn.
    expect(copied.attachments).toEqual([]);

    const runner = await recoverUnansweredPrompts([opening], {
      exists: async (path) => path.endsWith(".mp4"),
      slackThread: true,
      locate: async () => ({
        error:
          "this session works on a Runner, which downloads cannot be copied to yet",
      }),
    });
    expect(runner.note).toContain(
      "- abc-Clip 1.mp4: not available here (this session works on a Runner",
    );
    expect(runner.note).not.toContain("/uploads/s/abc-Clip 1.mp4");
    expect(runner.attachments).toEqual([]);
  });

  test("is empty when nothing was left unanswered", async () => {
    expect(await recoverUnansweredPrompts([])).toEqual({
      note: "",
      attachments: [],
      images: [],
    });
    const blank = await recoverUnansweredPrompts([
      { ...opening, content: " ", videos: [], files: [], images: [] },
    ]);
    expect(blank.note).toBe("");
  });
});
