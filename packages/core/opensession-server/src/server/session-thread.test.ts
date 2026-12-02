import { describe, expect, test } from "bun:test";
import { sessionThread } from "./session-thread";
import type { TranscriptEntry } from "./types";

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
    timestamp: `2026-12-02T08:${String(n).padStart(2, "0")}:00Z`,
    ...patch,
  };
}

const transcript = [
  entry("user", "Fix the flaky upload test"),
  entry("assistant", "Looking at it"),
  entry("tool_use", "", { toolName: "Bash", toolInput: { command: "ls" } }),
  entry("tool_result", "a.ts"),
  entry("assistant", "Fixed it."),
  entry("user", "Open a PR"),
  entry("assistant", "Pushing the branch"),
  entry("tool_use", "", {
    toolName: "Write",
    toolInput: { file_path: "a.ts", content: "x".repeat(5000) },
  }),
  entry("tool_result", "ok"),
  entry("system", "", { turnBoundary: true }),
  entry("assistant", "PR #12 is open."),
];

describe("sessionThread", () => {
  test("first ask, a count of what is between, and the latest turn", () => {
    const thread = sessionThread(transcript);
    expect(thread.first?.content).toBe("Fix the flaky upload test");
    expect(thread.hidden).toBe(2);
    expect(thread.entries.map((e) => [e.type, e.content])).toEqual([
      ["user", "Open a PR"],
      ["tool_use", ""],
      ["assistant", "PR #12 is open."],
    ]);
  });

  test("tool calls keep short input fields, never a file body", () => {
    const write = sessionThread(transcript).entries[1]!;
    expect(write.toolInput).toEqual({
      file_path: "a.ts",
      content: expect.stringMatching(/^x{240}…$/),
    });
  });

  test("all sends every message and tool call after the first ask", () => {
    const thread = sessionThread(transcript, { all: true });
    expect(thread.hidden).toBe(0);
    expect(thread.entries.filter((e) => e.type === "assistant")).toHaveLength(
      4,
    );
    expect(thread.entries.some((e) => e.type === "tool_result")).toBe(false);
  });

  test("a single ask is its own latest turn", () => {
    const thread = sessionThread(transcript.slice(0, 5));
    expect(thread.hidden).toBe(0);
    expect(thread.entries.map((e) => e.content)).toEqual(["", "Fixed it."]);
  });

  test("carries the latest turn's plan whole", () => {
    const thread = sessionThread([
      entry("user", "Map the Alps"),
      entry("tool_use", "", {
        toolName: "todowrite",
        toolInput: {
          todos: [
            { content: "Find the Alps", status: "completed" },
            { content: "Draw them", status: "in_progress" },
          ],
        },
      }),
      entry("tool_use", "", { toolName: "Bash", toolInput: { command: "ls" } }),
    ]);
    expect(thread.plan).toEqual([
      { content: "Find the Alps", status: "completed" },
      { content: "Draw them", status: "in_progress" },
    ]);
    expect(sessionThread([entry("user", "Hi")]).plan).toBeUndefined();
  });

  test("lists the media the agent showed in the latest turn", () => {
    const thread = sessionThread([
      entry("user", "Show me"),
      entry("assistant", "Before", { images: ["/media?path=a"] }),
      entry("tool_use", "", { toolName: "Bash", toolInput: { command: "ls" } }),
      entry("assistant", "After", {
        images: ["/media?path=b"],
        videos: ["/media?path=v"],
      }),
    ]);
    expect(thread.shown).toEqual({
      images: ["/media?path=a", "/media?path=b"],
      videos: ["/media?path=v"],
    });
  });
});
