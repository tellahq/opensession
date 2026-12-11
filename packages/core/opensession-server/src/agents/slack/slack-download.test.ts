import { describe, expect, test } from "bun:test";
import { createMcpRuntime } from "../../server/mcp-runtime";
import { createPiMcpBridge } from "../../server/pi-mcp-bridge";
import type { SlackFileRef } from "./slack-api";
import { createSlackComposeMcpServer } from "./slack-compose-tools";
import {
  downloadForSession,
  resolveSlackDownload,
  slackDownloadDir,
  slackDownloadReport,
  type SlackDownloadApi,
} from "./slack-download";

const ref = (id: string): SlackFileRef => ({
  id,
  name: `${id}.mp4`,
  mimetype: "video/quicktime",
  url: `https://files.slack.test/${id}`,
  size: 30 * 1024 * 1024,
});

const own = [{ channel: "C1", threadTs: "1.1" }];
const ids = (plan: { files: SlackFileRef[] }) => plan.files.map((f) => f.id);

function fakeApi(
  threads: Record<
    string,
    SlackFileRef[] | Error | { truncated: SlackFileRef[] }
  >,
): SlackDownloadApi & { read: string[] } {
  const read: string[] = [];
  return {
    read,
    threadFiles: async (channel, threadTs) => {
      read.push(`${channel}/${threadTs}`);
      const found = threads[`${channel}/${threadTs}`];
      if (found instanceof Error) throw found;
      if (found && "truncated" in found)
        return { files: found.truncated, truncated: true };
      return { files: found ?? [], truncated: false };
    },
  };
}

describe("resolveSlackDownload", () => {
  test("no arguments fetches every file in the session's Slack threads", async () => {
    const api = fakeApi({
      "C1/1.1": [ref("F1"), ref("F2")],
      "C2/2.2": [ref("F2"), ref("F3")],
    });
    const plan = await resolveSlackDownload(
      {},
      [...own, { channel: "C2", threadTs: "2.2" }],
      api,
    );
    expect(ids(plan)).toEqual(["F1", "F2", "F3"]);
    expect(plan.incomplete).toEqual([]);
  });

  test("a file id picks one file from the session's threads", async () => {
    const api = fakeApi({ "C1/1.1": [ref("F1"), ref("F2")] });
    expect(
      ids(await resolveSlackDownload({ file_id: "F2" }, own, api)),
    ).toEqual(["F2"]);
  });

  test("naming one of the session's threads reads only that one", async () => {
    const api = fakeApi({ "C1/1.1": [ref("F1")], "C2/2.2": [ref("F2")] });
    const plan = await resolveSlackDownload(
      { channel: "C2", thread_ts: "2.2" },
      [...own, { channel: "C2", threadTs: "2.2" }],
      api,
    );
    expect(ids(plan)).toEqual(["F2"]);
    expect(api.read).toEqual(["C2/2.2"]);
  });

  test("another thread or a file outside the session's threads is refused, unread", async () => {
    const api = fakeApi({ "C1/1.1": [ref("F1")], "C9/9.9": [ref("F9")] });
    await expect(
      resolveSlackDownload({ channel: "C9", thread_ts: "9.9" }, own, api),
    ).rejects.toThrow("only reads this session's own Slack threads");
    expect(api.read).toEqual([]);
    await expect(
      resolveSlackDownload({ file_id: "F9" }, own, api),
    ).rejects.toThrow("not attached in this session's Slack threads");
  });

  test("a session with no Slack threads has nothing to fetch", async () => {
    await expect(resolveSlackDownload({}, [], fakeApi({}))).rejects.toThrow(
      "did not start from a Slack thread",
    );
    await expect(
      resolveSlackDownload({ file_id: "F1" }, [], fakeApi({})),
    ).rejects.toThrow("did not start from a Slack thread");
  });

  test("channel and thread_ts go together", async () => {
    await expect(
      resolveSlackDownload({ channel: "C1" }, own, fakeApi({})),
    ).rejects.toThrow("together");
  });

  test("a thread that fails part-way keeps the files already found", async () => {
    const api = fakeApi({});
    api.threadFiles = async () => ({
      files: [ref("F1")],
      truncated: true,
      error: "Slack could not read that thread: ratelimited",
    });
    const plan = await resolveSlackDownload({}, own, api);
    expect(ids(plan)).toEqual(["F1"]);
    expect(plan.incomplete).toEqual([
      "thread C1/1.1 stopped part-way (Slack could not read that thread: ratelimited)",
    ]);
  });

  test("a truncated listing is not proof a file is absent", async () => {
    const api = fakeApi({ "C1/1.1": { truncated: [ref("F1")] } });
    await expect(
      resolveSlackDownload({ file_id: "F9" }, own, api),
    ).rejects.toThrow("search was incomplete");
  });

  test("an unreadable thread beside a readable one is reported, not dropped", async () => {
    const api = fakeApi({
      "C1/1.1": new Error("not_in_channel"),
      "C2/2.2": [ref("F2")],
    });
    const plan = await resolveSlackDownload(
      {},
      [...own, { channel: "C2", threadTs: "2.2" }],
      api,
    );
    expect(ids(plan)).toEqual(["F2"]);
    expect(plan.incomplete).toEqual([
      "thread C1/1.1 could not be read (not_in_channel)",
    ]);
  });

  test("when no thread can be read, the error is the answer", async () => {
    const api = fakeApi({ "C1/1.1": new Error("not_in_channel") });
    await expect(resolveSlackDownload({}, own, api)).rejects.toThrow(
      "not_in_channel",
    );
    await expect(
      resolveSlackDownload({ file_id: "F1" }, own, api),
    ).rejects.toThrow("not_in_channel");
  });
});

describe("slackDownloadReport", () => {
  test("lists saved paths, skipped files and gaps in the search", () => {
    const report = slackDownloadReport(
      [
        { file: ref("F1"), path: "/scratch/slack/slack-F1/F1.mp4" },
        { file: ref("F2"), error: "download failed (HTTP 403)" },
      ],
      ["thread C1/1.1 could not be read (not_in_channel)"],
    );
    expect(report).toContain("Downloaded 1 of 2 Slack file(s)");
    expect(report).toContain(
      "- F1.mp4 (video/quicktime, 30.0 MB, F1): /scratch/slack/slack-F1/F1.mp4",
    );
    expect(report).toContain("F2): not downloaded, download failed (HTTP 403)");
    expect(report).toContain("The search was incomplete");
    expect(report).toContain("- thread C1/1.1 could not be read");
  });

  test("says so when nothing was found", () => {
    expect(slackDownloadReport([])).toBe("No files were found.");
  });
});

describe("downloadForSession", () => {
  test("reports the path where the agent works, not the host's", async () => {
    const report = await downloadForSession(
      "bks-1",
      {},
      {
        sessionThreads: own,
        api: fakeApi({ "C1/1.1": [ref("F1"), ref("F2")] }),
        uploadsDir: "/uploads",
        download: async (files, dir) =>
          files.map((file) => ({
            file,
            path: `${dir}/slack-${file.id}/${file.name}`,
          })),
        place: async (_sessionId, files) =>
          files.map((file) =>
            file.path.includes("F1")
              ? { path: `/sandbox/scratch/slack/slack-F1/${file.name}` }
              : {
                  error:
                    "this session works on a Runner, which downloads cannot be copied to yet",
                },
          ),
      },
    );
    expect(report).toContain("Downloaded 1 of 2");
    expect(report).toContain(": /sandbox/scratch/slack/slack-F1/F1.mp4");
    expect(report).not.toContain("/uploads/");
    expect(report).toContain(
      "F2): not downloaded, this session works on a Runner",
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
