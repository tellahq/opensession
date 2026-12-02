import { expect, test } from "bun:test";
import { isSkinTone, tonedChar, withSkinTone } from "./emoji-skin";

test("a tone goes on emoji that take one, after the first character", () => {
  expect(tonedChar("\u{1F44D}", 3)).toBe("\u{1F44D}\u{1F3FC}");
  expect(tonedChar("✋", 6)).toBe("✋\u{1F3FF}");
  // Woman technologist: the tone sits before the joiner.
  expect(tonedChar("\u{1F469}‍\u{1F4BB}", 2)).toBe(
    "\u{1F469}\u{1F3FB}‍\u{1F4BB}",
  );
  expect(tonedChar("\u{1F389}", 4)).toBe("\u{1F389}");
  expect(tonedChar("\u{1F44D}", 1)).toBe("\u{1F44D}");
});

test("the name gains Slack's skin tone suffix", () => {
  const thumbs = { name: "+1", char: "\u{1F44D}" };
  expect(withSkinTone(thumbs, 2)).toEqual({
    name: "+1::skin-tone-2",
    char: "\u{1F44D}\u{1F3FB}",
  });
  expect(withSkinTone(thumbs, 1)).toBe(thumbs);
  const party = { name: "tada", char: "\u{1F389}" };
  expect(withSkinTone(party, 5)).toBe(party);
  const custom = { name: "shipit", char: ":shipit:", url: "x.png" };
  expect(withSkinTone(custom, 3)).toBe(custom);
  expect(isSkinTone(3)).toBe(true);
  expect(isSkinTone(7)).toBe(false);
});
