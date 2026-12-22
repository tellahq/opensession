import { describe, expect, test } from "bun:test";
import { askOf, nextAction, slugOf, type ChatRequest } from "./agent";
import type { DemoDataset } from "./dataset";
import { wrapContext } from "../../prompt-context";
import { withUploadsNote } from "../../uploads";
import { demoEntryTimes } from "./transcript";

const data: DemoDataset = {
  version: 1,
  me: "Ada",
  people: [{ name: "Ada" }],
  repos: [{ id: "acme-app", files: { "README.md": "# Acme\n" } }],
  sessions: [],
  scripts: [
    {
      match: "^Make it faster\\.$",
      steps: [
        { say: "Looking." },
        { read: "README.md" },
        { bash: "./scripts/test", description: "Running the tests" },
        { say: "Twice as fast." },
      ],
    },
    {
      match: "^Try the busy model$",
      steps: [
        { fail: "Overloaded", status: 529, times: 2 },
        { say: "Through." },
      ],
    },
    {
      match: "^Try my recording$",
      steps: [
        {
          call: "opensession-local-files_request_local_files",
          input: { purpose: "Which recording?" },
          refused: "Then I stop here.",
        },
        { say: "Got it." },
      ],
    },
  ],
};

const all = ["read", "write", "edit", "bash"];

/** The conversation so far: what was asked and what each tool returned. */
function request(ask: string, results: string[] = [], tools = all) {
  return {
    messages: [
      { role: "user", content: ask },
      ...results.map((content) => ({ role: "tool", content })),
    ],
    tools: tools.map((name) => ({ function: { name } })),
  } satisfies ChatRequest;
}

describe("the scripted agent", () => {
  test("walks a script one tool at a time", async () => {
    const ask = "Make it faster.";
    expect(await nextAction(request(ask), data)).toMatchObject({
      text: "Looking.",
      tool: { name: "read" },
    });
    expect(await nextAction(request(ask, ["# Acme"]), data)).toMatchObject({
      tool: { name: "bash" },
    });
    expect(await nextAction(request(ask, ["# Acme", "ok"]), data)).toEqual({
      text: "Twice as fast.",
    });
  });

  test("fails as often as the script says, then answers", async () => {
    const ask = request("Try the busy model");
    for (let i = 0; i < 2; i++)
      expect((await nextAction(ask, data)).error).toEqual({
        status: 529,
        message: "Overloaded",
      });
    expect(await nextAction(ask, data)).toEqual({ text: "Through." });
  });

  test("asks for a file, and takes no for an answer", async () => {
    const ask = "Try my recording";
    expect(
      await nextAction(request(ask, [], ["mcp_call", ...all]), data),
    ).toEqual({
      tool: {
        name: "mcp_call",
        input: {
          name: "opensession-local-files_request_local_files",
          arguments: { purpose: "Which recording?" },
        },
      },
    });
    expect(
      await nextAction(request(ask, ["The person sent 1 file(s)"]), data),
    ).toEqual({ text: "Got it." });
    expect(
      await nextAction(
        request(ask, ["The person declined to send files."]),
        data,
      ),
    ).toEqual({ text: "Then I stop here." });
  });

  test("never claims a change in a chat that may only read", async () => {
    const reader = ["read", "bash"];
    const ask = "Add a share button";
    const found = "README.md:1:# share";
    const last = await nextAction(
      request(ask, [found, "# share"], reader),
      data,
    );
    expect(last.tool).toBeUndefined();
    expect(last.text).toContain("README.md");
    expect(last.text).not.toContain("notes/");
  });

  test("hands work out when it coordinates", async () => {
    const turn = request(
      "Start a session to cache frames",
      [],
      ["spawn_task", ...all],
    );
    turn.messages.unshift({
      role: "user",
      content: "Coordinator mode is on for the workspace.",
    });
    expect(await nextAction(turn, data)).toMatchObject({
      tool: { name: "spawn_task" },
    });
  });
});

test("opens the files a message brings", async () => {
  const content = withUploadsNote("What is in these?", [
    { name: "views.csv", path: "/uploads/it's/1-views.csv" },
    { name: "Notes.zip", path: "/uploads/2-Notes.zip" },
  ]);
  expect(askOf(content)).toBe("What is in these?");
  const opened = await nextAction(request(content), data);
  expect(opened.tool?.name).toBe("bash");
  expect(opened.tool?.input.command).toContain(
    `head -5 '/uploads/it'\\''s/1-views.csv'`,
  );
  expect(opened.tool?.input.command).toContain(
    "unzip -Z1 '/uploads/2-Notes.zip'",
  );
  const said = await nextAction(request(content, ["day,views\n1,20"]), data);
  expect(said.text).toContain("day,views\n1,20");
  // A file on its own is a message too.
  expect(askOf(withUploadsNote("", [{ name: "a", path: "/a" }]))).toBe(
    "What is in this?",
  );
});

test("picks a script up again when the server says it ended", async () => {
  const scripts = [
    { match: "^Back it up$", steps: [{ say: "Started." }] },
    { match: 'Script "Backup"', steps: [{ say: "Backed up." }] },
  ];
  const woken = (text: string) => ({
    messages: [
      { role: "user", content: "Back it up" },
      { role: "assistant", content: "Started." },
      { role: "user", content: wrapContext(text) },
    ],
    tools: [],
  });
  const said = async (text: string) =>
    (await nextAction(woken(text), { ...data, scripts })).text;
  expect(await said('Script "Backup" (sr-1) finished.')).toBe("Backed up.");
  // A restart picks up what was asked.
  expect(await said("The server restarted. Go on.")).toBe("Started.");
});

test("the ask is what the person typed", () => {
  expect(askOf("[Grace] Ship it")).toBe("Ship it");
  expect(slugOf("Fix the export button, please!", 3)).toBe("fix-the-export");
});

test("a transcript ends when its session last did something", () => {
  const now = Date.parse("2026-01-01T12:00:00Z");
  const times = demoEntryTimes(
    {
      ago: 10,
      transcript: [{ user: "Hi" }, { text: "Hello", seconds: 30 }],
    },
    now,
  );
  expect(times[1]).toBe(now - 600_000);
  expect(times[0]).toBe(now - 630_000);
});
