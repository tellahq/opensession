import { describe, expect, test } from "bun:test";
import { createMcpRuntime } from "../../server/mcp-runtime";
import { createPiMcpBridge } from "../../server/pi-mcp-bridge";
import type { SlackFileRef } from "./slack-api";
import {
  resolveSlackDownload,
  slackDownloadDir,
  slackDownloadReport,
  createSlackComposeMcpServer,
} from "./slack-compose-tools";

const ref = (id: string): SlackFileRef => ({
  id,
  name: `${id}.mp4`,
  mimetype: "video/quicktime",
  url: `https://files.slack.test/${id}`,
  size: 30 * 1024 * 1024,
});

function fakeApi(threads: Record<string, SlackFileRef[] | Error>) {
  const looked: string[] = [];
  return {
    looked,
    api: {
      threadFiles: async (channel: string, threadTs: string) => {
        const found = threads[`${channel}/${threadTs}`];
        if (found instanceof Error) throw found;
        return found ?? [];
      },
      fileById: async (fileId: string) => {
        looked.push(fileId);
        return ref(fileId);
      },
    },
  };
}

describe("resolveSlackDownload", () => {
  test("no arguments fetches every file in the session's Slack thread", async () => {
    const { api } = fakeApi({ "C1/1.1": [ref("F1"), ref("F2")] });
    const files = await resolveSlackDownload(
      {},
      [{ channel: "C1", threadTs: "1.1" }],
      api,
    );
    expect(files.map((f) => f.id)).toEqual(["F1", "F2"]);
  });

  test("a file id narrows to that file, found in the session's threads", async () => {
    const { api, looked } = fakeApi({ "C1/1.1": [ref("F1"), ref("F2")] });
    const files = await resolveSlackDownload(
      { file_id: "F2" },
      [{ channel: "C1", threadTs: "1.1" }],
      api,
    );
    expect(files.map((f) => f.id)).toEqual(["F2"]);
    expect(looked).toEqual([]);
  });

  test("a file id outside the session's threads falls back to files.info", async () => {
    const { api, looked } = fakeApi({ "C1/1.1": [ref("F1")] });
    const files = await resolveSlackDownload(
      { file_id: "F9" },
      [{ channel: "C1", threadTs: "1.1" }],
      api,
    );
    expect(files.map((f) => f.id)).toEqual(["F9"]);
    expect(looked).toEqual(["F9"]);
  });

  test("a named thread is read instead of the session's own", async () => {
    const { api } = fakeApi({ "C2/2.2": [ref("F5")] });
    const files = await resolveSlackDownload(
      { channel: "C2", thread_ts: "2.2" },
      [],
      api,
    );
    expect(files.map((f) => f.id)).toEqual(["F5"]);
  });

  test("a file id missing from a named thread is an error, not a lookup", async () => {
    const { api, looked } = fakeApi({ "C2/2.2": [ref("F5")] });
    await expect(
      resolveSlackDownload(
        { file_id: "F9", channel: "C2", thread_ts: "2.2" },
        [],
        api,
      ),
    ).rejects.toThrow("not attached in that thread");
    expect(looked).toEqual([]);
  });

  test("needs a thread or a file outside a Slack session", async () => {
    const { api } = fakeApi({});
    await expect(resolveSlackDownload({}, [], api)).rejects.toThrow(
      "did not start from a Slack thread",
    );
    await expect(
      resolveSlackDownload({ channel: "C1" }, [], api),
    ).rejects.toThrow("together");
  });

  test("an unreadable session thread surfaces its error when nothing else has files", async () => {
    const { api } = fakeApi({ "C1/1.1": new Error("not_in_channel") });
    await expect(
      resolveSlackDownload({}, [{ channel: "C1", threadTs: "1.1" }], api),
    ).rejects.toThrow("not_in_channel");
  });
});

describe("slackDownloadReport", () => {
  test("lists saved paths and skipped files", () => {
    const report = slackDownloadReport([
      { file: ref("F1"), path: "/uploads/s/slack/slack-F1/F1.mp4" },
      { file: ref("F2"), error: "download failed (HTTP 403)" },
    ]);
    expect(report).toContain("Downloaded 1 of 2 Slack file(s)");
    expect(report).toContain(
      "- F1.mp4 (video/quicktime, 30.0 MB, F1): /uploads/s/slack/slack-F1/F1.mp4",
    );
    expect(report).toContain("F2): not downloaded, download failed (HTTP 403)");
  });

  test("says so when a thread has no files", () => {
    expect(slackDownloadReport([])).toBe(
      "No files are attached in that thread.",
    );
  });
});

test("downloads land in the session's own uploads folder", () => {
  expect(slackDownloadDir("bks-1", "/uploads")).toBe("/uploads/bks-1/slack");
});

test("mcp_search finds the download tool for a plain request", async () => {
  const runtime = await createMcpRuntime({
    mcpServers: [],
    deniedToolIds: new Set(),
    inProcessMcp: {
      "opensession-slack": createSlackComposeMcpServer({ sessionId: "os-t" }),
    },
  });
  try {
    const real = await runtime.catalog();
    // The Slack server's own file and thread tools compete for the same words.
    const external = [
      [
        "slack_slack_upload_file",
        "Upload a local file (image, video, PDF, log, ...) and share it in a channel, or in a thread when thread_ts is given.",
      ],
      ["slack_slack_get_thread_replies", "Get all replies in a message thread"],
    ].map(([id, description]) => ({
      id: id!,
      server: "slack",
      name: id!.slice("slack_".length),
      label: id!,
      description: description!,
      inputSchema: { type: "object" },
    }));
    const bridge = await createPiMcpBridge({
      ...runtime,
      catalog: async () => [...real, ...external],
    });
    for (const query of [
      "slack download file attachment",
      "download slack video",
    ]) {
      const result = await bridge.discoveryTools[0]!.execute(
        "call-1",
        { query, limit: 1 },
        undefined,
        undefined,
        {} as any,
      );
      expect((result.content[0] as { text: string }).text).toContain(
        "opensession-slack_slack_download_file",
      );
    }
  } finally {
    await runtime.close();
  }
});
