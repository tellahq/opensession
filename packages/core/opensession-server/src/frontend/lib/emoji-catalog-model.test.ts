import { describe, expect, test } from "bun:test";
import type { EmojiCatalogPayload } from "../../shared/slack-emoji";
import {
  buildCatalog,
  composerEmojiMatches,
  fallbackCatalog,
  searchCatalog,
  withTone,
} from "./emoji-catalog-model";
import { emojiMatches } from "./emoji";

const payload: EmojiCatalogPayload = {
  standard: [
    {
      id: "people",
      entries: [
        {
          n: "+1",
          c: "👍",
          a: ["thumbsup"],
          w: "thumbs up sign",
          t: ["👍🏻", "👍🏼", "👍🏽", "👍🏾", "👍🏿"],
        },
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
  custom: [{ n: "partyparrot", u: "https://emoji.example.test/parrot.gif" }],
};

const names = (list: { name: string }[]) => list.map((entry) => entry.name);

describe("emoji catalog", () => {
  test("keeps Slack's categories and puts custom emoji last", () => {
    const catalog = buildCatalog(payload);
    expect(catalog.categories.map((c) => c.id)).toEqual([
      "people",
      "food",
      "travel",
      "flags",
      "custom",
    ]);
    expect(catalog.categories.at(-1)!.entries[0]).toMatchObject({
      name: "partyparrot",
      char: "",
      url: "https://emoji.example.test/parrot.gif",
    });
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
    expect(names(searchCatalog(catalog, "parrot"))).toEqual(["partyparrot"]);
    expect(searchCatalog(catalog, " ")).toEqual([]);
  });

  test("a skin tone names it the way Slack does", () => {
    const thumbs = buildCatalog(payload).byName.get("+1")!;
    expect(withTone(thumbs, 0)).toBe(thumbs);
    expect(withTone(thumbs, 3)).toMatchObject({
      name: "+1::skin-tone-4",
      char: "👍🏽",
    });
    const pizza = buildCatalog(payload).byName.get("pizza")!;
    expect(withTone(pizza, 3)).toBe(pizza);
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
