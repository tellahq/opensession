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
  verifiedGrantOwner,
} from "./slack-download";

const ref = (id: string): SlackFileRef => ({
  id,
  name: `${id}.mp4`,
  mimetype: "video/quicktime",
  url: `https://files.slack.test/${id}`,
  size: 30 * 1024 * 1024,
});

const own = [{ channel: "C1", threadTs: "1.1" }];
/** The turn's person's own Slack grant, or none. */
const allowed = async () => "xoxp-person";
const denied = async () => undefined;
const ids = (plan: { files: Array<{ file: SlackFileRef }> }) =>
  plan.files.map((planned) => planned.file.id);

function fakeApi(
  threads: Record<
    string,
    SlackFileRef[] | Error | { truncated: SlackFileRef[] }
  >,
): SlackDownloadApi & { looked: string[]; tokens: Array<string | undefined> } {
  const looked: string[] = [];
  const tokens: Array<string | undefined> = [];
  return {
    looked,
    tokens,
    threadFiles: async (channel, threadTs, token) => {
      tokens.push(token);
      const found = threads[`${channel}/${threadTs}`];
      if (found instanceof Error) throw found;
      if (found && "truncated" in found)
        return { files: found.truncated, truncated: true };
      return { files: found ?? [], truncated: false };
    },
    fileById: async (fileId, token) => {
      tokens.push(token);
      looked.push(fileId);
      return ref(fileId);
    },
  };
}

describe("resolveSlackDownload", () => {
  test("no arguments fetches every file in the session's Slack thread", async () => {
    const api = fakeApi({ "C1/1.1": [ref("F1"), ref("F2")] });
    const plan = await resolveSlackDownload({}, own, denied, api);
    expect(ids(plan)).toEqual(["F1", "F2"]);
    expect(plan.incomplete).toEqual([]);
  });

  test("a file id in the session's threads needs no wider access", async () => {
    const api = fakeApi({ "C1/1.1": [ref("F1"), ref("F2")] });
    const plan = await resolveSlackDownload(
      { file_id: "F2" },
      own,
      denied,
      api,
    );
    expect(ids(plan)).toEqual(["F2"]);
    expect(api.looked).toEqual([]);
  });

  test("naming the session's own thread needs no wider access", async () => {
    const api = fakeApi({ "C1/1.1": [ref("F1")] });
    const plan = await resolveSlackDownload(
      { channel: "C1", thread_ts: "1.1" },
      own,
      denied,
      api,
    );
    expect(ids(plan)).toEqual(["F1"]);
  });

  test("another thread or file is refused without the person's own Slack grant", async () => {
    const api = fakeApi({ "C1/1.1": [ref("F1")], "C9/9.9": [ref("F9")] });
    await expect(
      resolveSlackDownload(
        { channel: "C9", thread_ts: "9.9" },
        own,
        denied,
        api,
      ),
    ).rejects.toThrow("has not connected one");
    await expect(
      resolveSlackDownload({ file_id: "F9" }, own, denied, api),
    ).rejects.toThrow("has not connected one");
    expect(api.looked).toEqual([]);
  });

  test("with a grant, another thread and an unknown id are read as the person", async () => {
    const api = fakeApi({ "C1/1.1": [ref("F1")], "C9/9.9": [ref("F9")] });
    const thread = await resolveSlackDownload(
      { channel: "C9", thread_ts: "9.9" },
      own,
      allowed,
      api,
    );
    expect(ids(thread)).toEqual(["F9"]);
    expect(thread.files[0]!.token).toBe("xoxp-person");
    const byId = await resolveSlackDownload(
      { file_id: "F7" },
      own,
      allowed,
      api,
    );
    expect(ids(byId)).toEqual(["F7"]);
    expect(api.looked).toEqual(["F7"]);
    expect(byId.files[0]!.token).toBe("xoxp-person");
    // The session's own thread was read with the bot, the rest as the person.
    expect(api.tokens).toEqual(["xoxp-person", undefined, "xoxp-person"]);
  });

  test("a file id missing from a fully read named thread is an error", async () => {
    const api = fakeApi({ "C9/9.9": [ref("F5")] });
    await expect(
      resolveSlackDownload(
        { file_id: "F9", channel: "C9", thread_ts: "9.9" },
        [],
        allowed,
        api,
      ),
    ).rejects.toThrow("not attached in that thread");
    expect(api.looked).toEqual([]);
  });

  test("a truncated listing is not proof a file is absent", async () => {
    const api = fakeApi({ "C1/1.1": { truncated: [ref("F1")] } });
    await expect(
      resolveSlackDownload({ file_id: "F9" }, own, denied, api),
    ).rejects.toThrow("search was incomplete");
    const plan = await resolveSlackDownload(
      { file_id: "F9", channel: "C1", thread_ts: "1.1" },
      own,
      allowed,
      api,
    );
    expect(ids(plan)).toEqual(["F9"]);
  });

  test("a thread that fails part-way keeps the files already found", async () => {
    const api = fakeApi({});
    api.threadFiles = async () => ({
      files: [ref("F1")],
      truncated: true,
      error: "Slack could not read that thread: ratelimited",
    });
    const plan = await resolveSlackDownload({}, own, denied, api);
    expect(ids(plan)).toEqual(["F1"]);
    expect(plan.incomplete).toEqual([
      "thread C1/1.1 stopped part-way (Slack could not read that thread: ratelimited)",
    ]);
  });

  test("an unreadable thread beside a readable one is reported, not dropped", async () => {
    const api = fakeApi({
      "C1/1.1": new Error("not_in_channel"),
      "C2/2.2": [ref("F2")],
    });
    const plan = await resolveSlackDownload(
      {},
      [...own, { channel: "C2", threadTs: "2.2" }],
      denied,
      api,
    );
    expect(ids(plan)).toEqual(["F2"]);
    expect(plan.incomplete).toEqual([
      "thread C1/1.1 could not be read (not_in_channel)",
    ]);
  });

  test("a bare file id still tries the person's lookup when the bot cannot read the thread", async () => {
    const api = fakeApi({ "C1/1.1": new Error("not_in_channel") });
    const plan = await resolveSlackDownload(
      { file_id: "F7" },
      own,
      allowed,
      api,
    );
    expect(ids(plan)).toEqual(["F7"]);
    expect(plan.files[0]!.token).toBe("xoxp-person");
    // Without a grant, the thread's own error is the answer.
    await expect(
      resolveSlackDownload({ file_id: "F7" }, own, denied, api),
    ).rejects.toThrow("not_in_channel");
  });

  test("when no thread can be read, the error is the answer", async () => {
    const api = fakeApi({ "C1/1.1": new Error("not_in_channel") });
    await expect(resolveSlackDownload({}, own, denied, api)).rejects.toThrow(
      "not_in_channel",
    );
  });

  test("needs a thread or a file outside a Slack session", async () => {
    const api = fakeApi({});
    await expect(resolveSlackDownload({}, [], denied, api)).rejects.toThrow(
      "did not start from a Slack thread",
    );
    await expect(
      resolveSlackDownload({ channel: "C1" }, [], denied, api),
    ).rejects.toThrow("together");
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
        personalToken: denied,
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

test("a file found through the person's grant is downloaded with it", async () => {
  const used: Array<string | undefined> = [];
  await downloadForSession(
    "bks-1",
    { channel: "C9", thread_ts: "9.9" },
    {
      sessionThreads: own,
      personalToken: allowed,
      api: fakeApi({ "C9/9.9": [ref("F9")] }),
      uploadsDir: "/uploads",
      download: async (files, dir, token) => {
        used.push(token);
        return files.map((file) => ({ file, path: `${dir}/${file.name}` }));
      },
      place: async (_sessionId, files) => files.map((f) => ({ path: f.path })),
    },
  );
  expect(used).toEqual(["xoxp-person"]);
});

describe("verifiedGrantOwner", () => {
  const team: Record<string, { slackId: string }> = {
    "ada-gh": { slackId: "UADA" },
    Ada: { slackId: "UADA" },
    Grace: { slackId: "UGRACE" },
  };
  const resolve = (ref: string) => team[ref] ?? null;

  test("the session's verified owner, on a turn they sent", () => {
    expect(verifiedGrantOwner("Ada", "ada-gh", resolve)).toBe("ada-gh");
  });

  test("no grant for another sender, even a teammate", () => {
    expect(verifiedGrantOwner("Grace", "ada-gh", resolve)).toBeUndefined();
  });

  test("no grant without a verified owner, whatever the sender's name", () => {
    // An unmapped Slack sender whose profile name matches a teammate.
    expect(verifiedGrantOwner("Ada", undefined, resolve)).toBeUndefined();
    expect(verifiedGrantOwner("Ada", "stranger", resolve)).toBeUndefined();
  });

  test("no grant for a turn nobody sent", () => {
    expect(verifiedGrantOwner(null, "ada-gh", resolve)).toBeUndefined();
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
