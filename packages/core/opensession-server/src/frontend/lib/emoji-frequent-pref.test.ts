import { beforeAll, beforeEach, describe, expect, test } from "bun:test";
import type { EmojiEntry } from "./emoji";

const store = new Map<string, string>();
const events = new EventTarget();
Object.assign(globalThis, {
  localStorage: {
    getItem: (key: string) => store.get(key) ?? null,
    setItem: (key: string, value: string) => void store.set(key, value),
    removeItem: (key: string) => void store.delete(key),
  },
  window: events,
  fetch: () => Promise.reject(new Error("offline in tests")),
});

let pref: typeof import("./emoji-frequent-pref");
let emoji: typeof import("./emoji");

beforeAll(async () => {
  pref = await import("./emoji-frequent-pref");
  emoji = await import("./emoji");
});
beforeEach(() => store.clear());

const names = (entries: EmojiEntry[]) => entries.map((entry) => entry.name);
const custom: EmojiEntry[] = [];

describe("topEmoji", () => {
  test("keeps the same array while a pick leaves the top unchanged", () => {
    const eyes = emoji.emojiByName("eyes")!;
    pref.noteEmojiUse(eyes);
    const first = pref.topEmoji(3, custom);
    expect(names(first)[0]).toBe("eyes");

    pref.noteEmojiUse(eyes);
    expect(pref.topEmoji(3, custom)).toBe(first);
  });

  test("returns the new top once a pick changes it", () => {
    const fire = emoji.emojiByName("fire")!;
    const before = pref.topEmoji(3, custom);
    pref.noteEmojiUse(fire);
    pref.noteEmojiUse(fire);
    const after = pref.topEmoji(3, custom);
    expect(after).not.toBe(before);
    expect(names(after)[0]).toBe("fire");
  });

  test("follows a new custom emoji list", () => {
    const party = { name: "partyparrot", char: ":partyparrot:", url: "x" };
    pref.noteEmojiUse(party);
    expect(names(pref.topEmoji(3, custom))).not.toContain("partyparrot");
    expect(names(pref.topEmoji(3, [party]))[0]).toBe("partyparrot");
  });
});
