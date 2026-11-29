import { expect, test } from "bun:test";
import { rankChannels, type BrowseChannel } from "./slack-browse";

const channel = (
  name: string,
  memberCount: number,
  purpose = "",
): BrowseChannel => ({ id: name, name, purpose, memberCount, member: false });

const all = [
  channel("design", 12),
  channel("design-crit", 4),
  channel("product-design", 20),
  channel("random", 40, "Anything goes, design memes too"),
  channel("support", 9),
];

test("an empty filter lists every channel, biggest first", () => {
  expect(rankChannels(all, "").map((c) => c.name)).toEqual([
    "random",
    "product-design",
    "design",
    "support",
    "design-crit",
  ]);
});

test("a name that starts with the filter beats one that contains it, then the purpose", () => {
  expect(rankChannels(all, "#Design").map((c) => c.name)).toEqual([
    "design",
    "design-crit",
    "product-design",
    "random",
  ]);
  expect(rankChannels(all, "zzz")).toEqual([]);
});
