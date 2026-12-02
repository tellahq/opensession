import { describe, expect, test } from "bun:test";
import { standardEmojiCatalog } from "./emoji";

describe("standard emoji catalog", () => {
  test("has every Slack picker category in Slack's order", () => {
    expect(standardEmojiCatalog().map((c) => c.id)).toEqual([
      "people",
      "nature",
      "food",
      "activities",
      "travel",
      "objects",
      "symbols",
      "flags",
    ]);
    for (const category of standardEmojiCatalog())
      expect(category.entries.length).toBeGreaterThan(50);
  });

  test("carries other short names, search words and five skin tones", () => {
    const people = standardEmojiCatalog()[0]!.entries;
    expect(people[0]?.n).toBe("grinning");
    const thumbs = people.find((e) => e.n === "+1");
    expect(thumbs).toMatchObject({ c: "👍", a: ["thumbsup"] });
    expect(thumbs?.w).toContain("thumbs up");
    expect(thumbs?.t).toHaveLength(5);
    expect(thumbs?.t?.[2]).toBe("👍🏽");
  });

  test("each short name appears once", () => {
    const all = standardEmojiCatalog().flatMap((c) => c.entries);
    expect(new Set(all.map((e) => e.n)).size).toBe(all.length);
    expect(all.length).toBeGreaterThan(1800);
  });
});
