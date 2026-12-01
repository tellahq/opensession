import { expect, test } from "bun:test";
import type { Conversation } from "./api/slack-channels";
import {
  broadcastMatches,
  channelContextAt,
  channelMatches,
  encodeComposerText,
} from "./channel-compose-tokens";

const list: Conversation[] = [
  { id: "C1", name: "design", kind: "channel" },
  { id: "C2", name: "design-crit", kind: "channel" },
  { id: "G1", name: "launch-plan", kind: "private" },
  { id: "D1", name: "Ada Lovelace", kind: "dm" },
];

test("a # being typed is found where a word starts", () => {
  expect(channelContextAt("see #des", 8)).toEqual({ start: 4, query: "des" });
  expect(channelContextAt("#", 1)).toEqual({ start: 0, query: "" });
  expect(channelContextAt("issue#4", 7)).toBeNull();
  expect(channelContextAt("see #a b", 8)).toBeNull();
});

test("channel suggestions put names that start with the query first", () => {
  expect(channelMatches(list, "crit").map((c) => c.id)).toEqual(["C2"]);
  expect(channelMatches(list, "").map((c) => c.id)).toEqual(["C1", "C2", "G1"]);
  expect(channelMatches(list, "plan").map((c) => c.id)).toEqual(["G1"]);
});

test("broadcasts match the start of what was typed", () => {
  expect(broadcastMatches("").map((b) => b.name)).toEqual([
    "here",
    "channel",
    "everyone",
  ]);
  expect(broadcastMatches("ch").map((b) => b.name)).toEqual(["channel"]);
  expect(broadcastMatches("ada")).toEqual([]);
});

test("sent text carries Slack's tokens for people, broadcasts and channels", () => {
  expect(
    encodeComposerText(
      "@here ping @Ada in #design-crit, not #design-x or #design",
      new Map([["Ada", "U1"]]),
      list,
    ),
  ).toBe("<!here> ping <@U1> in <#C2>, not #design-x or <#C1>");
  expect(encodeComposerText("mail me@channel.test", new Map(), list)).toBe(
    "mail me@channel.test",
  );
});
