import { expect, test } from "bun:test";
import type { SearchResult } from "./api/slack-channels";
import {
  groupSearchResults,
  hasSearchToken,
  searchDateOf,
  toggleSearchToken,
  withSearchDate,
} from "./channel-search";

const result = (channelId: string, ts: string): SearchResult => ({
  channelId,
  channelName: channelId,
  isDirect: false,
  message: { ts, userName: "Ada", text: "hi", isBot: false },
});

test("groups results by conversation, in the order the best match came", () => {
  const groups = groupSearchResults([
    result("C2", "3.0"),
    result("C1", "2.0"),
    result("C2", "1.0"),
  ]);
  expect(groups.map((g) => g.channelId)).toEqual(["C2", "C1"]);
  expect(groups[0]!.results.map((r) => r.message.ts)).toEqual(["3.0", "1.0"]);
});

test("recent searches keep the newest first, once each", async () => {
  const { withRecentSearch } = await import("./channel-search");
  expect(withRecentSearch(["a", "b"], "c")).toEqual(["c", "a", "b"]);
  expect(withRecentSearch(["a", "B"], " b ")).toEqual(["b", "a"]);
  expect(withRecentSearch(["a"], "  ")).toEqual(["a"]);
  expect(withRecentSearch(["a", "b", "c"], "d", 3)).toEqual(["d", "a", "b"]);
});

test("date filters swap Slack's date modifiers", () => {
  const now = new Date(2026, 11, 2, 9, 30);
  expect(withSearchDate("launch", "today", now)).toBe("launch on:2026-12-02");
  expect(withSearchDate("launch on:2026-12-02", "yesterday", now)).toBe(
    "launch on:2026-12-01",
  );
  expect(withSearchDate("after:2026-01-01 launch", "week", now)).toBe(
    "launch after:2026-11-24",
  );
  expect(withSearchDate("launch", "month", now)).toBe(
    "launch after:2026-11-01",
  );
  expect(withSearchDate("launch during:march", "any", now)).toBe("launch");
  expect(searchDateOf("launch", now)).toBe("any");
  expect(searchDateOf("launch after:2026-11-24", now)).toBe("week");
  expect(searchDateOf("launch on:2026-12-01", now)).toBe("yesterday");
  expect(searchDateOf("launch during:march", now)).toBe("custom");
});

test("toggles a modifier in and out, whatever its case", () => {
  expect(toggleSearchToken("launch", "from:me")).toBe("launch from:me");
  expect(toggleSearchToken("From:Me  launch", "from:me")).toBe("launch");
  expect(hasSearchToken("launch HAS:LINK", "has:link")).toBe(true);
  expect(hasSearchToken("launch", "has:link")).toBe(false);
});
