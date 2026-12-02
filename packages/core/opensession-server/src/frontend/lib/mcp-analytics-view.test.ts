import { describe, expect, test } from "bun:test";
import type { McpJourney } from "./api/mcp-analytics";
import {
  COMPLETED,
  ENDED,
  FAILED,
  journeyGraph,
  journeyHighlight,
  journeyInsights,
  journeyLabels,
  MAX_TOOLS_PER_STEP,
  OTHER,
} from "./mcp-analytics-view";

const j = (
  steps: string[],
  sessions: number,
  lastError = false,
  anyError = lastError,
): McpJourney => ({ steps, sessions, lastError, anyError });

describe("journeyGraph", () => {
  const journeys = [
    j(["add_voiceover_segment"], 5),
    j(["create_video", "add_voiceover_segment", "add_voiceover_segment"], 3),
    j(["create_video", "add_voiceover_segment"], 2, true),
  ];

  test("every column carries every session", () => {
    const graph = journeyGraph(journeys);
    expect(graph.sessions).toBe(10);
    for (let column = 0; column <= 5; column++) {
      const total = graph.nodes
        .filter((n) => n.column === column)
        .reduce((sum, n) => sum + n.sessions, 0);
      expect(total).toBe(10);
    }
  });

  test("short sessions end, and the outcome is their last call", () => {
    const graph = journeyGraph(journeys);
    const at = (column: number, label: string) =>
      graph.nodes.find((n) => n.column === column && n.label === label)
        ?.sessions;
    expect(at(2, ENDED)).toBe(5);
    expect(at(4, ENDED)).toBe(10);
    expect(at(5, COMPLETED)).toBe(8);
    expect(at(5, FAILED)).toBe(2);
  });

  test("failed sessions get bands of their own", () => {
    const graph = journeyGraph(journeys);
    const failed = graph.links.filter((l) => l.failed);
    expect(failed.length).toBe(5);
    expect(failed.every((l) => l.sessions === 2)).toBe(true);
  });

  test("bands fill their nodes exactly", () => {
    const graph = journeyGraph(journeys, { height: 200, gap: 4 });
    for (const node of graph.nodes.filter((n) => n.column > 0)) {
      const incoming = graph.links
        .filter((l) => l.target === node.id)
        .reduce((sum, l) => sum + l.width, 0);
      expect(incoming).toBeCloseTo(node.height, 5);
    }
  });

  test("folds quiet tools into Other but keeps the one in focus", () => {
    const many = Array.from({ length: MAX_TOOLS_PER_STEP + 3 }, (_, i) =>
      j([`tool_${i}`], 10 - i),
    );
    const graph = journeyGraph(many, { focus: "tool_8" });
    const first = graph.nodes.filter((n) => n.column === 1).map((n) => n.label);
    expect(first).toContain(OTHER);
    expect(first).toContain("tool_8");
    expect(first).not.toContain("tool_7");
  });
});

describe("journeyHighlight", () => {
  const graph = journeyGraph([
    j(["a", "b"], 4),
    j(["a", "c"], 3, true),
    j(["d"], 2),
  ]);

  test("a node lights every band its sessions travel, and counts them", () => {
    const lit = journeyHighlight(graph, { node: "1:a" });
    expect(lit.sessions).toBe(7);
    expect(lit.failed).toBe(3);
    expect(lit.nodes.has("2:b")).toBe(true);
    expect(lit.nodes.has("1:d")).toBe(false);
    const keys = [...lit.links];
    expect(keys.every((key) => graph.links.some((l) => l.key === key))).toBe(
      true,
    );
  });

  test("a band lights only the sessions on it", () => {
    const band = graph.links.find((l) => l.target === "2:c")!;
    const lit = journeyHighlight(graph, { link: band.key });
    expect(lit.sessions).toBe(3);
    expect(lit.nodes.has("2:b")).toBe(false);
  });
});

describe("journeyLabels", () => {
  test("labels never touch in a column, and the biggest node keeps its own", () => {
    const node = (id: string, y: number, sessions: number) => ({
      id,
      column: 1,
      label: id,
      kind: "tool" as const,
      sessions,
      failed: 0,
      y,
      height: 8,
    });
    const placed = journeyLabels(
      [node("small", 10, 2), node("big", 14, 9), node("far", 80, 1)],
      { height: 100, labelHeight: 16 },
    );
    expect(placed.has("big")).toBe(true);
    expect(placed.has("small")).toBe(false);
    expect(placed.has("far")).toBe(true);
  });
});

describe("journeyInsights", () => {
  test("reads out errors, the usual first call and what follows the focus", () => {
    const lines = journeyInsights(
      [
        j(["add_voiceover_segment", "add_voiceover_segment"], 6),
        j(
          ["create_video", "add_voiceover_segment", "create_clip"],
          3,
          false,
          true,
        ),
        j(["create_video", "add_voiceover_segment", "create_clip"], 1, true),
      ],
      "add_voiceover_segment",
    ).map((line) => line.parts.join(""));
    expect(lines).toEqual([
      "4 of 10 sessions with add_voiceover_segment hit an error (40%).",
      "Agents most often call add_voiceover_segment first (60% of the journeys below).",
      "Next, agents most often call add_voiceover_segment (60%).",
    ]);
  });

  test("nothing to say without sessions", () => {
    expect(journeyInsights([], null)).toEqual([]);
  });
});
