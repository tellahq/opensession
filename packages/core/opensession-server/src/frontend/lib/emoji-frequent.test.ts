import { describe, expect, test } from "bun:test";
import { EMOJI, EMOJI_CATEGORIES, emojiByChar, emojiSearch } from "./emoji";
import {
  FREQUENT_DEFAULTS,
  FREQUENT_HISTORY,
  frequentEmoji,
  parseHistory,
  recordUse,
} from "./emoji-frequent";

const names = (history: string[], limit = 18) =>
  frequentEmoji(history, limit).map((entry) => entry.name);

describe("frequently used emoji", () => {
  test("with no history, Slack's defaults fill the rows", () => {
    expect(names([])).toEqual(FREQUENT_DEFAULTS.slice(0, 18));
  });

  test("the most used leads, and a tie goes to the latest", () => {
    const history = ["rocket", "fire", "rocket", "eyes", "fire", "rocket"];
    expect(names(history).slice(0, 3)).toEqual(["rocket", "fire", "eyes"]);
    expect(names(["eyes", "fire"]).slice(0, 2)).toEqual(["eyes", "fire"]);
  });

  test("defaults pad the rest without repeating a used one", () => {
    const shown = names(["rocket"], 18);
    expect(shown[0]).toBe("rocket");
    expect(shown.filter((name) => name === "rocket")).toHaveLength(1);
    expect(shown).toHaveLength(18);
  });

  test("the history keeps only the latest picks, newest first", () => {
    let history: string[] = [];
    for (let i = 0; i < FREQUENT_HISTORY + 5; i++)
      history = recordUse(history, i % 2 ? "fire" : "eyes");
    expect(history).toHaveLength(FREQUENT_HISTORY);
    expect(recordUse(history, "tada")[0]).toBe("tada");
  });

  test("names that no longer exist are skipped", () => {
    expect(parseHistory("fire nope  eyes")).toEqual(["fire", "nope", "eyes"]);
    expect(parseHistory("")).toEqual([]);
    expect(names(["nope", "eyes"]).slice(0, 2)).toEqual(["eyes", "thumbsup"]);
  });

  test("every default is a real emoji", () => {
    expect(names([], FREQUENT_DEFAULTS.length)).toEqual(FREQUENT_DEFAULTS);
  });
});

describe("emoji categories", () => {
  test("every emoji is in exactly one category, in Slack's order", () => {
    expect(EMOJI_CATEGORIES.map((c) => c.id)).toEqual([
      "people",
      "nature",
      "objects",
      "symbols",
    ]);
    const all = EMOJI_CATEGORIES.flatMap((c) => c.entries);
    expect(all).toHaveLength(EMOJI.length);
    expect(new Set(all).size).toBe(EMOJI.length);
    for (const category of EMOJI_CATEGORIES)
      expect(category.entries.length).toBeGreaterThan(10);
  });

  test("a quick reaction's character finds its entry", () => {
    expect(emojiByChar("\u{1F44D}")?.name).toBe("thumbsup");
    expect(emojiByChar("❤️")?.name).toBe("heart");
  });
});

describe("picker search", () => {
  test("the exact name leads, so Enter on 'fire' picks the fire", () => {
    expect(emojiSearch("fire")[0]?.name).toBe("fire");
    expect(emojiSearch(":fire:")[0]?.name).toBe("fire");
    expect(emojiSearch("  ")).toEqual([]);
  });
});

test("a workspace emoji you use counts toward Frequently used", async () => {
  const { frequentEmoji } = await import("./emoji-frequent");
  const custom = [
    { name: "ship-it", char: ":ship-it:", url: "https://x.test/s.png" },
  ];
  expect(frequentEmoji(["ship-it", "ship-it"], 3, custom)[0]?.name).toBe(
    "ship-it",
  );
  expect(frequentEmoji(["ship-it"], 3).some((e) => e.name === "ship-it")).toBe(
    false,
  );
});
