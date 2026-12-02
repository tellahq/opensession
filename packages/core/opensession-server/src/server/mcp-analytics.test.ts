import { describe, expect, test } from "bun:test";
import {
  fillBuckets,
  isToolName,
  rangeStart,
  toIso,
  toJourney,
  toToolStat,
} from "./mcp-analytics";

describe("mcp analytics rows", () => {
  test("reads a journey row", () => {
    expect(toJourney([["a", "b", "", "c", "d", "e"], 1, 0, 7])).toEqual({
      steps: ["a", "b", "c", "d"],
      lastError: true,
      anyError: false,
      sessions: 7,
    });
    expect(toJourney([[], 0, 0, 1])).toBeNull();
    expect(toJourney(["nope", 0, 0, 1])).toBeNull();
  });

  test("reads a tool row", () => {
    expect(toToolStat(["get_video", "12", 2, 5])).toEqual({
      tool: "get_video",
      calls: 12,
      errors: 2,
      sessions: 5,
    });
    expect(toToolStat(["", 1, 0, 1])).toBeNull();
  });

  test("PostHog's zoneless times are UTC", () => {
    expect(toIso("2026-12-02 09:00:00")).toBe("2026-12-02T09:00:00.000Z");
    expect(toIso("2026-12-02T09:00:00+01:00")).toBe("2026-12-02T08:00:00.000Z");
    expect(toIso("")).toBe("");
  });

  test("tool names are checked before they reach a query", () => {
    expect(isToolName("add_voiceover_segment")).toBe(true);
    expect(isToolName("server/tool.name-2")).toBe(true);
    expect(isToolName("x' or 1=1")).toBe(false);
    expect(isToolName("")).toBe(false);
  });
});

describe("buckets", () => {
  const now = new Date("2026-12-02T09:41:00Z");

  test("a 7 day range is today and the six days before", () => {
    expect(new Date(rangeStart("7d", now)).toISOString()).toBe(
      "2026-11-26T00:00:00.000Z",
    );
    expect(new Date(rangeStart("24h", now)).toISOString()).toBe(
      "2026-12-01T10:00:00.000Z",
    );
  });

  test("quiet buckets are zero, not missing", () => {
    const start = rangeStart("7d", now);
    const filled = fillBuckets(
      [{ at: "2026-11-28T00:00:00.000Z", calls: 4, errors: 1 }],
      "7d",
      start,
    );
    expect(filled).toHaveLength(7);
    expect(filled[0]).toEqual({
      at: "2026-11-26T00:00:00.000Z",
      calls: 0,
      errors: 0,
    });
    expect(filled[2]).toEqual({
      at: "2026-11-28T00:00:00.000Z",
      calls: 4,
      errors: 1,
    });
    expect(filled[6]!.at).toBe("2026-12-02T00:00:00.000Z");
  });
});
