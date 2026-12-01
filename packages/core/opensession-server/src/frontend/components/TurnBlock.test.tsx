import { describe, expect, test } from "bun:test";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import type { TranscriptEntry } from "../lib/types";

// A sibling test may already have installed partial browser globals. Fill in
// this file's browser APIs without depending on test order.
const windowShim = globalThis.window ?? {};
Object.assign(windowShim, {
  addEventListener: () => {},
  removeEventListener: () => {},
  matchMedia: () => ({ matches: false }),
});
const documentShim = globalThis.document ?? {};
Object.assign(documentShim, {
  documentElement: { dataset: {}, style: {} },
  querySelector: () => null,
  addEventListener: () => {},
  removeEventListener: () => {},
});
const localStorageShim = globalThis.localStorage ?? {};
Object.assign(localStorageShim, {
  getItem: () => null,
  setItem: () => {},
  removeItem: () => {},
});
Object.assign(globalThis, {
  window: windowShim,
  document: documentShim,
  localStorage: localStorageShim,
});

const { ToolSection } = await import("./TurnBlock");
const { ToolCallBlock } = await import("./ToolCallBlock");

function toolUse<T>(
  id: string,
  toolName: string,
  toolInput: T,
): TranscriptEntry {
  return {
    id,
    type: "tool_use",
    content: "",
    timestamp: "2026-08-17T09:00:00.000Z",
    toolName,
    toolUseId: `use-${id}`,
    toolInput,
  };
}

function result(
  forId: string,
  extra: Partial<TranscriptEntry> = {},
): TranscriptEntry {
  return {
    id: `res-${forId}`,
    type: "tool_result",
    content: "done",
    timestamp: "2026-08-17T09:00:01.000Z",
    toolUseId: `use-${forId}`,
    ...extra,
  };
}

function edit(id: string, oldString: string, newString: string) {
  return toolUse(id, "Edit", {
    file_path: "src/x.ts",
    old_string: oldString,
    new_string: newString,
  });
}

function render(
  items: TranscriptEntry[],
  toolResults: Map<string, TranscriptEntry>,
  live = false,
) {
  return renderToStaticMarkup(
    React.createElement(ToolSection, {
      items,
      toolResults,
      live,
      expandAll: false,
    }),
  );
}

// The grouped row's numbers are cached per run, keyed on the run's last entry,
// so these all read through the cache: the point of each case is that a hit is
// only taken when nothing the row reports has moved.
describe("grouped tool run row", () => {
  test("reports the run's steps, tools and line counts", () => {
    const items = [
      toolUse("a", "Bash", { command: "ls" }),
      edit("b", "x", "y\nz"),
    ];
    const html = render(items, new Map());

    expect(html).toContain("Ran 1 command, edited 1 file");
    expect(html).toContain("Bash · Edit");
    expect(html).toContain("+2");
    expect(html).toContain("-1");
  });

  test("keeps find inside one uninterrupted run of steps", () => {
    const items = [
      toolUse("before", "read", { path: "src/App.tsx" }),
      toolUse("find", "find", { pattern: "**/*website*.ts", path: "scripts" }),
      toolUse("after", "bash", { command: "bun test" }),
    ];
    const html = render(items, new Map());

    expect(html.match(/data-tool-run="true"/g)).toHaveLength(1);
    expect(html).toContain("Read 1 file, ran 1 search, ran 1 command");
    expect(html).toContain("Read · Find · Bash");
    expect(html).not.toContain("**/*website*.ts");
  });

  test("keeps a directory listing inside the run around it", () => {
    const items = [
      toolUse("grep", "grep", { pattern: "tab", path: "src" }),
      toolUse("ls", "ls", { path: "src/frontend" }),
      toolUse("after", "grep", { pattern: "pane-header", path: "src" }),
    ];
    const html = render(items, new Map());

    expect(html.match(/data-tool-run="true"/g)).toHaveLength(1);
    expect(html).toContain("Ran 3 searches");
  });

  test("keeps skills and checklist updates inside routine steps", () => {
    const items = [
      toolUse("before", "read", { path: "src/App.tsx" }),
      toolUse("skill", "skill", { skill: "better-ui" }),
      toolUse("task-create", "TaskCreate", { subject: "Verify the worker" }),
      toolUse("task-update", "TaskUpdate", {
        taskId: "1",
        status: "in_progress",
      }),
      toolUse("plan", "todowrite", {
        todos: [{ content: "Verify the worker", status: "in_progress" }],
      }),
      toolUse("after", "bash", { command: "bun test" }),
    ];
    const html = render(items, new Map());

    expect(html.match(/data-tool-run="true"/g)).toHaveLength(1);
    expect(html).toContain(
      "Read 1 file, loaded 1 skill, updated the plan, ran 1 command",
    );
    expect(html).toContain(
      "Read · Skill · TaskCreate · TaskUpdate · TodoWrite · Bash",
    );
    expect(html).not.toContain("better-ui");
    expect(html).not.toContain("Verify the worker");
  });

  test("keeps ListAgents inside routine steps", () => {
    const items = [
      toolUse("before", "read", { path: "src/App.tsx" }),
      toolUse("agents", "ListAgents", {}),
      toolUse("after", "bash", { command: "bun test" }),
    ];
    const toolResults = new Map([
      ["use-agents", result("agents", { isError: true })],
    ]);
    const html = render(items, toolResults);

    expect(html.match(/data-tool-run="true"/g)).toHaveLength(1);
    expect(html).toContain("Read 1 file, called 1 tool, ran 1 command");
    expect(html).toContain("Read · ListAgents · Bash");
  });

  test("groups consecutive MCP calls as routine work", () => {
    const items = [
      toolUse("send-a", "opensession-sessions_send_to_session", {
        id: "os-a",
        message: "First update",
      }),
      toolUse("send-b", "opensession-sessions_send_to_session", {
        id: "os-b",
        message: "Second update",
      }),
    ];
    const html = render(items, new Map());

    expect(html).toContain('data-tool-run="true"');
    expect(html).toContain("Called 2 tools");
    expect(html).toContain("opensession-sessions_send_to_session ×2");
  });

  test("keeps asset-writing MCP calls directly accessible", () => {
    const items = [
      toolUse("asset-a", "opensession-assets_write_asset", {
        path: "report/index.html",
        content: "<h1>Report</h1>",
      }),
      toolUse("asset-b", "opensession-assets_write_asset", {
        path: "report/data.json",
        content: "{}",
      }),
    ];
    const html = render(items, new Map());

    expect(html).not.toContain('data-tool-run="true"');
    expect(html).toContain("report/index.html");
    expect(html).toContain("report/data.json");
  });

  test("does not repeat a failed result on the grouped row", () => {
    const items = [
      toolUse("fail-a", "Bash", { command: "ls" }),
      toolUse("fail-b", "Bash", { command: "false" }),
    ];
    const withError = new Map([
      ["use-fail-b", result("fail-b", { isError: true })],
    ]);
    const html = render(items, withError);

    // The individual step still carries its quiet Error state when opened.
    // Repeating a failure count on the folded row made routine failures feel
    // like a turn-level alert.
    expect(html).not.toContain("failed");
    expect(html).not.toContain("text-red/80");
  });

  test("keeps an individual failed step neutral", () => {
    const entry = toolUse("quiet-failure", "Bash", { command: "false" });
    const html = renderToStaticMarkup(
      React.createElement(ToolCallBlock, {
        entry,
        result: result("quiet-failure", {
          content: "Command exited with status 1",
          isError: true,
          featuredMedia: ["detail"],
        }),
      }),
    );

    expect(html).toContain(">Error<");
    // The animated collapsible panel, not a bare one that would snap.
    expect(html).toContain("collapsible__collapsible.panel");
    // The expanded detail names the failure. A trailing × looked like a close
    // button and repeated the same state on the summary row.
    expect(html).not.toContain('d="M17.25 6.75L6.75 17.25"');
    expect(html).not.toContain("text-red/70");
    expect(html).not.toContain("text-red/80");
    expect(html).not.toContain("border-red/25");
  });

  test("picks up media a result carries for an unchanged run", () => {
    const items = [
      toolUse("media-a", "Bash", { command: "ls" }),
      toolUse("media-b", "Read", { file_path: "shot.png" }),
    ];
    expect(render(items, new Map())).not.toContain("image");

    const withImage = new Map([
      [
        "use-media-b",
        result("media-b", { images: ["/media?path=/tmp/a.png"] }),
      ],
    ]);

    // The picture itself, as a thumbnail under the folded run's row.
    const html = render(items, withImage);
    expect(html).toContain("data-run-images");
    expect(html).toContain('src="/media?path=/tmp/a.png"');
  });

  test("shows a run's pictures once each, however often they were taken", () => {
    const items = [
      toolUse("shot-a", "Bash", { command: "capture" }),
      toolUse("shot-b", "Bash", { command: "capture" }),
    ];
    const shot = "/media?path=/tmp/same.png";
    const html = render(
      items,
      new Map([
        ["use-shot-a", result("shot-a", { images: [shot] })],
        ["use-shot-b", result("shot-b", { images: [shot] })],
      ]),
    );
    expect(html.split(`src="${shot}"`).length - 1).toBe(1);
  });

  test("re-derives when an earlier call is replaced but the last one stands", () => {
    // mergeTranscriptEntries replaces an entry rather than mutating it, and a
    // call earlier in the run can be replaced while the last one is untouched.
    // That is the case a cache keyed on the last entry alone would get wrong.
    const last = edit("keep", "a", "b");
    // One line each way per edit, so the run stands at +2/-2 to start with.
    const before = [edit("grow", "one", "two"), last];
    expect(render(before, new Map())).toContain(">+2<");

    // The replaced call now writes three lines instead of one.
    const after = [edit("grow", "one", "two\nthree\nfour"), last];
    const html = render(after, new Map());

    expect(html).toContain(">+4<");
    expect(html).toContain(">-2<");
  });

  test("counts a step with no result as running only while live", () => {
    const items = [
      toolUse("live-a", "Bash", { command: "sleep 1" }),
      toolUse("live-b", "Bash", { command: "sleep 2" }),
    ];

    expect(render(items, new Map(), false)).not.toContain("running");
    expect(render(items, new Map(), true)).toContain("running");
  });

  test("names the step a folded run is still waiting on", () => {
    const items = [
      toolUse("wait-a", "Bash", { command: "git status" }),
      toolUse("wait-b", "Bash", { command: "cargo test --release" }),
    ];
    const results = new Map([["use-wait-a", result("wait-a")]]);

    // In words: the folded row never dumps the tool name and its command.
    expect(render(items, results, true)).toContain("Running a command");
    expect(render(items, results, true)).not.toContain("cargo test");
    expect(render(items, results, false)).not.toContain("Running a command");
  });

  test("folds a lone routine call into a sentence", () => {
    const items = [toolUse("lone", "Bash", { command: "sed -i s/a/b/ x.res" })];
    const results = new Map([["use-lone", result("lone")]]);
    const settled = render(items, results, false);
    expect(settled).toContain('data-tool-run="true"');
    expect(settled).toContain("Ran 1 command");
    expect(settled).toContain("Show 1 grouped step:");
    expect(settled).not.toContain("sed -i");
    // Running, the sentence and the spinner say it all.
    expect(render(items, new Map(), true)).not.toContain("Running a command");
  });

  test("renders identically for identical inputs", () => {
    const items = [
      toolUse("same-a", "Bash", { command: "ls" }),
      edit("same-b", "x", "y"),
    ];
    const results = new Map([["use-same-a", result("same-a")]]);

    expect(render(items, results)).toBe(render(items, results));
  });
});

describe("suggested task", () => {
  test("survives the work fold as a card with a prefilled new-session link", async () => {
    const { TurnBlock } = await import("./TurnBlock");
    const items = [
      toolUse("s", "opensession-sessions_suggest_task", {
        title: "Avoid false failure after subagent yield handoff",
        description: "Shown as a failed main turn.",
        instructions: "Handle the handoff without the red error.",
        repo: "opensession",
      }),
    ];
    const html = renderToStaticMarkup(
      React.createElement(TurnBlock, {
        items,
        toolResults: new Map(),
        live: false,
      }),
    );
    expect(html).toContain("Suggested task");
    expect(html).toContain("Avoid false failure after subagent yield handoff");
    expect(html).toContain("Start session");
    expect(html).toContain(
      'href="/new?prompt=Handle+the+handoff+without+the+red+error.&amp;repo=opensession"',
    );
    // The fold is closed by default; the card is outside it, not behind it.
    expect(html).toContain('aria-expanded="false"');
  });

  test("closes once started from this browser", async () => {
    const { TurnBlock } = await import("./TurnBlock");
    const { STARTED_SUGGESTED_TASKS_KEY } =
      await import("../lib/started-suggested-tasks");
    const items = [
      toolUse("s", "opensession-sessions_suggest_task", {
        title: "Fix the flag",
        instructions: "Fix it.",
      }),
    ];
    const render = (sessionId: string) =>
      renderToStaticMarkup(
        React.createElement(TurnBlock, {
          items,
          toolResults: new Map(),
          live: false,
          sessionId,
        }),
      );
    const getItem = localStorage.getItem;
    localStorage.getItem = (key: string) =>
      key === STARTED_SUGGESTED_TASKS_KEY ? `os-a:${items[0].id}` : null;
    try {
      expect(render("os-a")).not.toContain("Suggested task");
      expect(render("os-b")).toContain("Suggested task");
    } finally {
      localStorage.getItem = getItem;
    }
  });
});

describe("open work fold", () => {
  test("leaves counts to the grouped row instead of repeating them above it", async () => {
    const { TurnBlock } = await import("./TurnBlock");
    const items: TranscriptEntry[] = [
      {
        id: "say",
        type: "assistant",
        content: "Checking the build.",
        timestamp: "2026-08-17T09:00:00.000Z",
      },
      toolUse("a", "Bash", { command: "ls" }),
      toolUse("b", "Bash", { command: "pwd" }),
    ];
    const getItem = localStorage.getItem;
    localStorage.getItem = (key: string) =>
      key === "opensession-turn-activity" ? "open" : null;
    try {
      const html = renderToStaticMarkup(
        React.createElement(TurnBlock, {
          items,
          toolResults: new Map(),
          live: false,
        }),
      );
      expect(html).toContain('aria-expanded="true"');
      expect(html).toContain("Ran 2 commands");
      expect(html).not.toContain("ran 2 commands");
    } finally {
      localStorage.getItem = getItem;
    }
  });
});

describe("live shimmer", () => {
  const shimmers = (html: string) =>
    html.match(/data-text-shimmer=""/g)?.length ?? 0;

  test("shimmers only the newest running call", () => {
    const items = [
      toolUse("par-a", "Bash", { command: "sleep 1" }),
      toolUse("par-b", "Bash", { command: "sleep 2" }),
    ];
    const html = renderToStaticMarkup(
      React.createElement(ToolSection, {
        items,
        toolResults: new Map(),
        live: true,
        expandAll: true,
      }),
    );
    expect(shimmers(html)).toBe(1);
  });

  test("stops on a running call once a later thought is live", async () => {
    const { TurnBlock } = await import("./TurnBlock");
    const items: TranscriptEntry[] = [
      {
        id: "say",
        type: "assistant",
        content: "Rerunning the checks.",
        timestamp: "2026-08-17T09:00:00.000Z",
      },
      toolUse("a", "Bash", { command: "bun run check" }),
      toolUse("b", "Bash", { command: "bun test" }),
      {
        id: "think",
        type: "assistant",
        content: "**Comparing the timeouts**",
        isReasoning: true,
        timestamp: "2026-08-17T09:00:02.000Z",
      },
    ];
    const getItem = localStorage.getItem;
    localStorage.getItem = (key: string) =>
      key === "opensession-turn-activity" ? "open" : null;
    try {
      const html = renderToStaticMarkup(
        React.createElement(TurnBlock, {
          items,
          toolResults: new Map([["use-a", result("a")]]),
          live: true,
        }),
      );
      expect(shimmers(html)).toBe(1);
      // The run still says what it is waiting on.
      expect(html).toContain("Running a command");
      expect(html).toMatch(/data-text-shimmer=""[^]*Thinking/);
    } finally {
      localStorage.getItem = getItem;
    }
  });
});

describe("open work fold hairline", () => {
  async function markup(last: boolean) {
    const { TurnBlock } = await import("./TurnBlock");
    const getItem = localStorage.getItem;
    localStorage.getItem = (key: string) =>
      key === "opensession-turn-activity" ? "open" : null;
    try {
      return renderToStaticMarkup(
        React.createElement(TurnBlock, {
          items: [toolUse("a", "Bash", { command: "ls" })],
          toolResults: new Map(),
          live: false,
          last,
        }),
      );
    } finally {
      localStorage.getItem = getItem;
    }
  }

  test("divides the work from what follows it", async () => {
    const html = await markup(false);
    expect(html).toContain('aria-expanded="true"');
    expect(html).toContain("border-b border-line");
  });

  test("drops the line when nothing follows the work", async () => {
    const html = await markup(true);
    expect(html).toContain('aria-expanded="true"');
    expect(html).not.toContain("border-b border-line");
  });
});

describe("TurnBlock featured media", () => {
  test("keeps screenshots marked in narration visible when the turn folds", async () => {
    const { TurnBlock } = await import("./TurnBlock");
    const shot = "/media?path=%2Ftmp%2Fafter.png";
    const incidental = "/media?path=%2Ftmp%2Fmentioned.png";
    const items: TranscriptEntry[] = [
      toolUse("narr-a", "Bash", { command: "ls" }),
      {
        id: "narr-msg",
        type: "assistant",
        content: `Here are the screenshots.\n\n![](${shot})`,
        timestamp: "2026-08-17T09:00:02.000Z",
        images: [shot, incidental],
        featuredMedia: [shot],
      },
      toolUse("narr-b", "Bash", { command: "ls" }),
    ];
    const html = renderToStaticMarkup(
      React.createElement(TurnBlock, {
        items,
        toolResults: new Map([
          ["use-narr-a", result("narr-a")],
          ["use-narr-b", result("narr-b")],
        ]),
        live: false,
      }),
    );
    const strip = html.slice(html.lastIndexOf("data-featured-media"));

    expect(html).toContain('aria-expanded="false"');
    expect(strip).toContain(shot);
    // Only what the marker named: a path that merely turned up stays folded.
    expect(strip).not.toContain(incidental);
  });
});
