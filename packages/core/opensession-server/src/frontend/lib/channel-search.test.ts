import { expect, test } from "bun:test";
import type { SearchResult } from "./api/slack-channels";
import {
  groupSearchResults,
  hasSearchToken,
  searchDateOf,
  searchFromOf,
  searchInOf,
  splitSearchQuery,
  searchLabel,
  hasSearchFilters,
  withoutSearchFilters,
  joinSearchQuery,
  withSearchIn,
  withSearchFrom,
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

test("a From filter keeps to one person", () => {
  expect(withSearchFrom("launch", "U123")).toBe("launch from:<@U123>");
  expect(withSearchFrom("from:<@U123> launch", "U456")).toBe(
    "launch from:<@U456>",
  );
  expect(withSearchFrom("launch from:<@U123>", null)).toBe("launch");
  expect(searchFromOf("launch from:<@u123>")).toBe("U123");
  expect(searchFromOf("launch from:me")).toBeUndefined();
});

test("an In filter keeps to one channel", () => {
  expect(withSearchIn("launch", "C123")).toBe("launch in:<#C123>");
  expect(withSearchIn("in:#design launch", "C456")).toBe("launch in:<#C456>");
  expect(withSearchIn("launch in:<#C123>", null)).toBe("launch");
  expect(searchInOf("launch in:<#c123|design>")).toEqual({ id: "C123" });
  expect(searchInOf("in:#Design launch")).toEqual({ name: "design" });
  expect(searchInOf("launch")).toBeUndefined();
});

test("the field shows the words, the chips keep the ids", () => {
  const parts = splitSearchQuery("launch from:<@U1> in:<#C2> has:link");
  expect(parts).toEqual({
    text: "launch has:link",
    filters: ["from:<@U1>", "in:<#C2>"],
  });
  expect(joinSearchQuery(" deploy  ", parts.filters)).toBe(
    "deploy from:<@U1> in:<#C2>",
  );
  expect(joinSearchQuery("", [])).toBe("");
});

test("a past search reads with names, not ids", () => {
  const channels = new Map([["C2", "design"]]);
  const people = new Map([["U1", "Ada Lovelace"]]);
  const label = (q: string) =>
    searchLabel(
      q,
      (id) => {
        const channel = channels.get(id);
        return channel === undefined ? undefined : { channel };
      },
      (id) => people.get(id),
    );
  expect(label("launch from:<@U1> in:<#C2>")).toBe(
    "launch from Ada Lovelace in #design",
  );
  expect(label("in:<#C9> from:<@U9>")).toBe("in a channel from someone");
  expect(label("launch has:link")).toBe("launch has:link");
});

test("clearing filters keeps the words", () => {
  const q = "launch from:<@U1> in:#design after:2026-11-24 HAS:LINK is:thread";
  expect(hasSearchFilters(q)).toBe(true);
  expect(withoutSearchFilters(q)).toBe("launch");
  expect(hasSearchFilters("launch plan")).toBe(false);
  expect(withoutSearchFilters("from:me")).toBe("");
});

test("the In filter keeps to a direct message by the other person", () => {
  expect(withSearchIn("launch", "U123")).toBe("launch in:<@U123>");
  expect(withSearchIn("launch in:<#C1>", "U123")).toBe("launch in:<@U123>");
  expect(searchInOf("launch in:<@u123>")).toEqual({ person: "U123" });
  expect(splitSearchQuery("plan in:<@U123>")).toEqual({
    text: "plan",
    filters: ["in:<@U123>"],
  });
  expect(
    searchLabel(
      "plan in:<@U123>",
      () => undefined,
      (id) => (id === "U123" ? "Ada" : undefined),
    ),
  ).toBe("plan with Ada");
});

test("a past search in a group message reads with its people", () => {
  expect(
    searchLabel(
      "plan in:<#G1>",
      (id) => (id === "G1" ? { people: "Ada, Grace" } : undefined),
      () => undefined,
    ),
  ).toBe("plan with Ada, Grace");
});
