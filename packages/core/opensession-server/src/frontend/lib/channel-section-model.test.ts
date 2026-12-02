import { expect, test } from "bun:test";
import type { Conversation } from "./api/slack-channels";
import {
  decodeHidden,
  decodeSections,
  movedChannel,
  sidebarGroups,
  type ChannelSection,
} from "./channel-section-model";

const rows: Conversation[] = [
  { id: "C1", name: "chat", kind: "channel" },
  { id: "C2", name: "proj-desktop", kind: "channel" },
  { id: "C3", name: "random", kind: "channel" },
  { id: "D1", name: "Grace", kind: "dm" },
];

test("sections come first in their own order, the rest under the built-ins", () => {
  const sections: ChannelSection[] = [
    { id: "start", name: "Start", channels: ["C1", "D1", "CGONE"] },
    { id: "projects", name: "Projects", emoji: "💡", channels: ["C2"] },
  ];
  const groups = sidebarGroups(rows, sections);
  expect(groups.map((g) => [g.title, g.rows.map((r) => r.id)])).toEqual([
    ["Start", ["C1", "D1"]],
    ["Projects", ["C2"]],
    ["Channels", ["C3"]],
    ["Direct messages", []],
    ["Hidden", []],
  ]);
  expect(groups[1]!.emoji).toBe("💡");
});

test("moving a conversation takes it out of its old section", () => {
  const sections: ChannelSection[] = [
    { id: "a", name: "A", channels: ["C1", "C2"] },
    { id: "b", name: "B", channels: [] },
  ];
  expect(movedChannel(sections, "C1", "b")).toEqual([
    { id: "a", name: "A", channels: ["C2"] },
    { id: "b", name: "B", channels: ["C1"] },
  ]);
  expect(movedChannel(sections, "C2", null)[0]!.channels).toEqual(["C1"]);
});

test("reads only well-formed sections", () => {
  expect(decodeSections("nope")).toBeNull();
  expect(
    decodeSections(
      JSON.stringify([{ id: "a", name: "A", channels: ["C1"] }, { id: 3 }]),
    ),
  ).toEqual([{ id: "a", name: "A", channels: ["C1"] }]);
});

test("hidden conversations fold under Hidden, unless open or a DM with news", () => {
  const sections: ChannelSection[] = [
    { id: "start", name: "Start", channels: ["C1"] },
  ];
  const all: Conversation[] = [
    ...rows,
    { id: "D2", name: "Alan", kind: "dm", unread: true },
  ];
  const hidden = new Set(["C1", "C3", "D1", "D2"]);
  const groups = sidebarGroups(all, sections, hidden, "C3");
  expect(groups.map((g) => [g.key, g.rows.map((r) => r.id)])).toEqual([
    ["start", []],
    ["channels", ["C2", "C3"]],
    ["direct", ["D2"]],
    ["hidden", ["C1", "D1"]],
  ]);
});

test("reads a stored hidden list", () => {
  expect(decodeHidden('["C1", 2, "D1"]')).toEqual(["C1", "D1"]);
  expect(decodeHidden("{}")).toBe(null);
  expect(decodeHidden(null)).toBe(null);
});

test("a folded group keeps its unread rows and the open one", async () => {
  const { foldedRows, isFolded } = await import("./channel-section-model");
  const row = (
    id: string,
    extra: Partial<Conversation> = {},
  ): Conversation => ({
    id,
    name: id,
    kind: "channel",
    ...extra,
  });
  const rows = [
    row("a"),
    row("b", { unread: true }),
    row("c", { unreadCount: 2 }),
    row("d"),
  ];
  expect(foldedRows(rows, "d").map((r) => r.id)).toEqual(["b", "c", "d"]);
  expect(isFolded("hidden", new Set())).toBe(true);
  expect(isFolded("hidden", new Set(["hidden"]))).toBe(false);
  expect(isFolded("channels", new Set(["channels"]))).toBe(true);
});

test("rows sort by name or recency, and Jump to filters by name", async () => {
  const { jumpMatches, sortedRows } = await import("./channel-section-model");
  const list: Conversation[] = [
    { id: "1", name: "random", kind: "channel", latestTs: "5.0" },
    { id: "2", name: "Design", kind: "channel", latestTs: "9.0" },
    { id: "3", name: "proj-design", kind: "channel" },
  ];
  expect(sortedRows(list, "alpha").map((c) => c.id)).toEqual(["2", "3", "1"]);
  expect(sortedRows(list, "recent").map((c) => c.id)).toEqual(["2", "1", "3"]);
  expect(sortedRows(list, "default").map((c) => c.id)).toEqual(["1", "2", "3"]);
  expect(jumpMatches(list, "#des").map((c) => c.id)).toEqual(["2", "3"]);
  expect(jumpMatches(list, " ")).toEqual([]);
});

test("a dropped conversation lands before the row it was dropped on", async () => {
  const { movedChannel } = await import("./channel-section-model");
  const sections = [
    { id: "s1", name: "Start", channels: ["a", "b", "c"] },
    { id: "s2", name: "Later", channels: ["d"] },
  ];
  expect(movedChannel(sections, "c", "s1", "a")[0]!.channels).toEqual([
    "c",
    "a",
    "b",
  ]);
  const across = movedChannel(sections, "d", "s1", "b");
  expect(across.map((s) => s.channels)).toEqual([["a", "d", "b", "c"], []]);
  expect(movedChannel(sections, "a", "s2")[1]!.channels).toEqual(["d", "a"]);
});
