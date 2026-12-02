import { describe, expect, test } from "bun:test";
import type { EmojiCatalogPayload } from "../../shared/slack-emoji";
import {
  buildCatalog,
  composerEmojiMatches,
  fallbackCatalog,
  searchCatalog,
} from "./emoji-catalog-model";
import { emojiMatches } from "./emoji";

const payload: EmojiCatalogPayload = {
  standard: [
    {
      id: "people",
      entries: [
        { n: "+1", c: "👍", a: ["thumbsup"], w: "thumbs up sign" },
        { n: "firefighter", c: "🧑‍🚒", w: "firefighter" },
      ],
    },
    { id: "food", entries: [{ n: "pizza", c: "🍕", w: "slice of pizza" }] },
    { id: "travel", entries: [{ n: "fire", c: "🔥", w: "fire" }] },
    {
      id: "flags",
      entries: [{ n: "flag-nl", c: "🇳🇱", w: "netherlands flag" }],
    },
  ],
};

const custom = [
  {
    name: "partyparrot",
    char: ":partyparrot:",
    url: "https://emoji.example.test/parrot.gif",
  },
];

const names = (list: readonly { name: string }[]) =>
  list.map((entry) => entry.name);

describe("emoji catalog", () => {
  test("keeps Slack's categories, labelled in sentence case", () => {
    const catalog = buildCatalog(payload);
    expect(catalog.categories.map((c) => c.id)).toEqual([
      "people",
      "food",
      "travel",
      "flags",
    ]);
    expect(catalog.categories[1]!.label).toBe("Food & drink");
  });

  test("other short names and the hand-picked words find an emoji", () => {
    const catalog = buildCatalog(payload);
    expect(catalog.byName.get("thumbsup")?.char).toBe("👍");
    expect(names(searchCatalog(catalog, "lgtm"))).toEqual(["+1"]);
  });

  test("an exact name leads, then names that start with it", () => {
    const catalog = buildCatalog(payload);
    expect(names(searchCatalog(catalog, "fire"))).toEqual([
      "fire",
      "firefighter",
    ]);
    expect(names(searchCatalog(catalog, ":pizza:"))).toEqual(["pizza"]);
  });

  test("words in the Unicode name find what short names miss", () => {
    const catalog = buildCatalog(payload);
    expect(names(searchCatalog(catalog, "netherlands"))).toEqual(["flag-nl"]);
    expect(names(searchCatalog(catalog, "slice"))).toEqual(["pizza"]);
    expect(searchCatalog(catalog, " ")).toEqual([]);
  });

  test("the workspace's own emoji are searched too", () => {
    const catalog = buildCatalog(payload);
    expect(names(searchCatalog(catalog, "parrot", custom))).toEqual([
      "partyparrot",
    ]);
    expect(names(searchCatalog(catalog, "partyparrot", custom))).toEqual([
      "partyparrot",
    ]);
  });

  test("composer suggestions keep the hand-picked order, then fill", () => {
    const catalog = buildCatalog(payload);
    const curated = emojiMatches("pi");
    const out = composerEmojiMatches(catalog, curated, "pi", 20);
    expect(out.slice(0, curated.length)).toEqual(curated);
    expect(names(out)).toContain("pizza");
    expect(composerEmojiMatches(null, curated, "pi", 2)).toHaveLength(
      Math.min(2, curated.length),
    );
  });

  test("the stand-in catalog is the hand-picked list", () => {
    const catalog = fallbackCatalog();
    expect(catalog.categories.length).toBeGreaterThan(2);
    expect(catalog.byName.get("fire")?.char).toBe("🔥");
  });
});
