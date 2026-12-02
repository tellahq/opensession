import { describe, expect, test } from "bun:test";
import {
  DESK_SUGGESTIONS,
  deskLatestExchange,
  deskSuggestionText,
  needsYouItems,
} from "./desk";

describe("Desk suggestions", () => {
  test("a finished question fills the composer as written", () => {
    expect(deskSuggestionText("What needs me?")).toBe("What needs me?");
  });

  test("an unfinished opening leaves the caret after a space", () => {
    expect(deskSuggestionText("Check on…")).toBe("Check on ");
  });

  test("every suggestion is short enough for one pill", () => {
    for (const suggestion of DESK_SUGGESTIONS)
      expect(suggestion.length).toBeLessThanOrEqual(24);
  });
});

const entry = (id: string, type: string, turnBoundary = false) => ({
  id,
  type,
  turnBoundary,
});
const row = (id: string, role: string) => ({ id, role });

describe("the Desk's latest exchange", () => {
  test("starts at your last message", () => {
    const entries = [
      entry("u1", "user"),
      entry("a1", "assistant"),
      entry("u2", "user"),
      entry("t2", "tool_use"),
      entry("a2", "assistant"),
    ];
    const latest = deskLatestExchange(entries, undefined);
    expect(latest.trimmed).toBe(true);
    expect(latest.entries.map((e) => e.id)).toEqual(["u2", "t2", "a2"]);
  });

  test("a background turn is not your message", () => {
    const entries = [
      entry("u1", "user"),
      entry("a1", "assistant"),
      entry("b1", "user", true),
      entry("a2", "assistant"),
    ];
    expect(
      deskLatestExchange(entries, undefined).entries.map((e) => e.id),
    ).toEqual(entries.map((e) => e.id));
  });

  test("one exchange is left whole", () => {
    const entries = [entry("u1", "user"), entry("a1", "assistant")];
    expect(deskLatestExchange(entries, undefined).trimmed).toBe(false);
  });

  test("an indexed transcript is trimmed with its live entries kept", () => {
    const index = [
      row("u1", "user"),
      row("a1", "assistant"),
      row("u2", "user"),
      row("a2", "assistant"),
    ];
    const entries = [
      entry("a1", "assistant"),
      entry("u2", "user"),
      entry("a2", "assistant"),
      entry("live", "assistant"),
    ];
    const latest = deskLatestExchange(entries, index);
    expect(latest.index?.map((e) => e.id)).toEqual(["u2", "a2"]);
    expect(latest.entries.map((e) => e.id)).toEqual(["u2", "a2", "live"]);
  });
});

describe("Needs you", () => {
  const item = (sessionId: string) => ({
    sessionId,
    title: sessionId,
    lastActivity: "2026-12-02T08:00:00Z",
  });
  test("lists questions before work to check", () => {
    expect(
      needsYouItems({
        waiting: [item("asks")],
        review: [item("done")],
        running: [item("busy")],
        more: { waiting: 0, review: 0, running: 0 },
      }).map((i) => i.sessionId),
    ).toEqual(["asks", "done"]);
  });
});
