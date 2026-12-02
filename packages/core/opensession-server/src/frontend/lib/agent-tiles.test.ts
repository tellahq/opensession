import { describe, expect, test } from "bun:test";
import { z } from "zod";
import {
  agentTile,
  byUrgency,
  type AgentTile,
  clip,
  columnCount,
  dealColumns,
  outcomeLines,
  stepLabel,
  closingQuestion,
  currentStep,
  tileMedia,
  tileOption,
} from "./agent-tiles";
import type { DeskBoardItem } from "./desk";
import type { TranscriptEntry, UnifiedSession } from "./types";

let n = 0;
function entry(
  type: TranscriptEntry["type"],
  content = "",
  patch: Partial<TranscriptEntry> = {},
): TranscriptEntry {
  n += 1;
  return {
    id: `e${n}`,
    type,
    content,
    timestamp: "2026-12-02T08:00:00Z",
    ...patch,
  };
}

const item: DeskBoardItem = {
  sessionId: "s1",
  title: "Index the mountain ranges",
  repo: "atlas",
  lastActivity: "2026-12-02T08:00:00Z",
};

const commandInput = z.object({ command: z.string() });
const summarize = (e: TranscriptEntry) => {
  const input = commandInput.safeParse(e.toolInput);
  return `Ran ${input.success ? input.data.command : e.toolName}`;
};

/** A session with only the fields a test sets. */
function sessionWith(fields: Partial<UnifiedSession>): UnifiedSession {
  // SAFETY: agentTile reads only the optional fields each test sets.
  return fields as UnifiedSession;
}

describe("outcomeLines", () => {
  test("the first sentence is the headline, the next one the detail", () => {
    expect(
      outcomeLines(
        "Four old maps to draw from, all free to use. Each is public domain.\n\nMore below.",
      ),
    ).toEqual({
      headline: "Four old maps to draw from, all free to use.",
      detail: "Each is public domain.",
    });
  });

  test("markdown, media lines and code fall away", () => {
    expect(
      outcomeLines(
        "OPENSESSION_IMAGE: /tmp/a.png\n**Channels** now open on the [first click](https://x.test).\n\n```ts\ncode()\n```",
      ),
    ).toEqual({ headline: "Channels now open on the first click." });
  });

  test("a lead-in colon reads as a sentence, and e.g. does not split", () => {
    expect(outcomeLines("Fixed it, e.g. Safari works:").headline).toBe(
      "Fixed it, e.g. Safari works.",
    );
  });

  test("a second paragraph is the detail when the first is one sentence", () => {
    expect(outcomeLines("Done.\n\n- 212 spelled two ways").detail).toBe(
      "212 spelled two ways",
    );
  });
});

describe("tileOption", () => {
  test("(Recommended) becomes the filled answer", () => {
    expect(tileOption("Today's names (Recommended)")).toEqual({
      label: "Today's names",
      recommended: true,
    });
    expect(tileOption("The old names")).toEqual({
      label: "The old names",
      recommended: false,
    });
  });
});

describe("clip", () => {
  test("cuts at a word", () => {
    expect(clip("one two three four five six", 20)).toBe("one two three four…");
    expect(clip("short", 12)).toBe("short");
  });
});

describe("currentStep", () => {
  test("the latest tool call", () => {
    const entries = [
      entry("tool_use", "", { toolName: "Bash", toolInput: { command: "a" } }),
      entry("tool_use", "", { toolName: "Bash", toolInput: { command: "b" } }),
      entry("assistant", "thinking"),
    ];
    expect(currentStep(entries, summarize)).toBe("Ran b");
    expect(currentStep([], summarize)).toBeUndefined();
  });
});

describe("stepLabel", () => {
  test("a verb for the kind of work, a file by its name", () => {
    expect(stepLabel("edit", "src/gateway/router.ts")).toBe(
      "Editing router.ts",
    );
    expect(stepLabel("run", "bun test")).toBe("Running bun test");
    expect(stepLabel("checklist", "")).toBe("Updating the plan");
    expect(stepLabel("mcp", "Linear: list issues")).toBe("Linear: list issues");
  });
});

describe("byUrgency", () => {
  test("questions lead, the rest keep their order", () => {
    const t = (kind: AgentTile["kind"], id: string) => ({
      // SAFETY: byUrgency reads only the tile's kind.
      tile: { kind, id } as AgentTile,
      id,
    });
    expect(
      byUrgency([
        t("result", "a"),
        t("working", "b"),
        t("ask", "c"),
        t("result", "d"),
      ]).map((x) => x.id),
    ).toEqual(["c", "a", "d", "b"]);
  });
});

describe("closingQuestion", () => {
  test("an answer that ends on a question", () => {
    expect(
      closingQuestion("Fixed it.\n\nThe tests pass. Want me to open a PR?"),
    ).toBe("Want me to open a PR?");
    expect(closingQuestion("Fixed it. Is it? No.")).toBeUndefined();
  });
});

describe("tileMedia", () => {
  test("walkthrough first, then the answer's media, deduped", () => {
    const media = tileMedia(
      {
        walkthrough: {
          summary: "",
          publishedAt: "",
          video: "/tmp/demo.mp4",
          shots: [{ before: "/tmp/b.png", after: "/tmp/a.png" }],
        },
      },
      { images: ["/media?path=%2Ftmp%2Fa.png", "/u"] },
    );
    expect(media).toEqual([
      { kind: "video", src: "/media?path=%2Ftmp%2Fdemo.mp4" },
      { kind: "image", src: "/media?path=%2Ftmp%2Fa.png" },
      { kind: "image", src: "/u" },
    ]);
  });
});

describe("agentTile", () => {
  test("a question with answers is an ask tile", () => {
    const tile = agentTile({
      item: {
        ...item,
        question: {
          kind: "session",
          questionId: "q1",
          text: "Which name goes on ours?",
          options: ["Today's names (Recommended)", "The old names"],
        },
      },
      bucket: "waiting",
      summarize,
    });
    expect(tile).toMatchObject({
      kind: "ask",
      question: "Which name goes on ours?",
      answerable: true,
      options: [
        { label: "Today's names", recommended: true },
        { label: "The old names", recommended: false },
      ],
    });
  });

  test("an ask for a person elsewhere is answered in its session", () => {
    const tile = agentTile({
      item: {
        ...item,
        question: {
          kind: "human",
          questionId: "h1",
          text: "Ok?",
          options: ["Yes"],
        },
      },
      bucket: "waiting",
      summarize,
    });
    expect(tile).toMatchObject({ kind: "ask", answerable: false });
  });

  test("a running session shows its plan and what you asked", () => {
    const tile = agentTile({
      item,
      bucket: "running",
      session: sessionWith({ runStartedAt: "2026-12-02T07:58:00Z" }),
      thread: {
        first: entry("user", "Map the Alps"),
        hidden: 0,
        entries: [
          entry("user", "Map the **Alps**"),
          entry("tool_use", "", {
            toolName: "Bash",
            toolInput: { command: "x" },
          }),
        ],
        plan: [{ content: "Find the Alps", status: "completed" }],
      },
      summarize,
    });
    expect(tile).toMatchObject({
      kind: "working",
      ask: "Map the Alps",
      now: "Ran x",
      work: "Ran 1 command",
      plan: [{ content: "Find the Alps", status: "completed" }],
      since: "2026-12-02T07:58:00Z",
    });
  });

  test("finished work leads with what the agent said it did", () => {
    const tile = agentTile({
      item: { ...item, pr: { number: 12, state: "OPEN" } },
      bucket: "review",
      session: sessionWith({ prAdditions: 40, prDeletions: 2 }),
      thread: {
        first: entry("user", "Index them"),
        hidden: 0,
        entries: [entry("assistant", "Indexed 82 ranges. 3 had two names.")],
      },
      summarize,
    });
    expect(tile).toMatchObject({
      kind: "result",
      headline: "Indexed 82 ranges.",
      detail: "3 had two names.",
      pr: { number: 12, additions: 40, deletions: 2 },
    });
  });

  test("an answer that ends on a question asks it", () => {
    const tile = agentTile({
      item,
      bucket: "review",
      thread: {
        first: null,
        hidden: 0,
        entries: [entry("assistant", "Fixed the test. Want me to open a PR?")],
      },
      summarize,
    });
    expect(tile).toMatchObject({
      kind: "ask",
      question: "Want me to open a PR?",
      context: "Fixed the test.",
      prose: true,
    });
  });

  test("a leading mark does not lead the headline", () => {
    expect(outcomeLines("✓ CI: All checks passed").headline).toBe(
      "CI: All checks passed",
    );
  });

  test("a run that died is a failed tile", () => {
    const tile = agentTile({
      item,
      bucket: "review",
      session: sessionWith({
        lastRunError: { message: "Usage limit reached", at: "" },
      }),
      summarize,
    });
    expect(tile).toMatchObject({
      kind: "failed",
      error: "Usage limit reached",
    });
  });
});

describe("columns", () => {
  test("columns fit the width, up to three", () => {
    expect(columnCount(300)).toBe(1);
    expect(columnCount(700)).toBe(2);
    expect(columnCount(2000)).toBe(3);
  });

  test("tiles deal across the top row first", () => {
    expect(dealColumns([1, 2, 3, 4, 5], 3)).toEqual([[1, 4], [2, 5], [3]]);
  });
});
