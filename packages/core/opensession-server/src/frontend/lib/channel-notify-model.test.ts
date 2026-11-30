import { expect, test } from "bun:test";
import type { Conversation, SearchResult } from "./api/slack-channels";
import {
  directMessageAlerts,
  mentionAlerts,
  mentionCounts,
  plainText,
} from "./channel-notify-model";

const dm = (id: string, unreadCount?: number): Conversation => {
  const conversation: Conversation = { id, name: `Person ${id}`, kind: "dm" };
  if (unreadCount) {
    conversation.unread = true;
    conversation.unreadCount = unreadCount;
  }
  return conversation;
};

const mention = (
  channelId: string,
  ts: string,
  threadTs?: string,
): SearchResult => {
  const result: SearchResult = {
    channelId,
    channelName: "design",
    isDirect: false,
    message: {
      ts,
      text: "[[@You]] can you *look*?",
      userName: "Ada",
      isBot: false,
    },
  };
  if (threadTs) result.threadTs = threadTs;
  return result;
};

test("a direct message alerts when its unread count grows", () => {
  const before = [dm("D1"), dm("D2", 1), dm("D3")];
  const after = [dm("D1", 1), dm("D2", 1), dm("D3", 2)];
  expect(directMessageAlerts(null, after, new Set())).toEqual([]);
  expect(
    directMessageAlerts(before, after, new Set()).map((a) => a.channelId),
  ).toEqual(["D1", "D3"]);
  expect(directMessageAlerts(before, after, new Set(["D1"]), "D3")).toEqual([]);
  expect(directMessageAlerts(before, after, new Set())[1]?.body).toBe(
    "2 unread messages",
  );
});

test("mentions after the last announced one alert, oldest first", () => {
  const items = [
    mention("C1", "300.1"),
    mention("C2", "200.1"),
    mention("C1", "100.1"),
  ];
  expect(mentionAlerts(items, null, new Set())).toEqual([]);
  const alerts = mentionAlerts(items, "150", new Set(["C2"]));
  expect(alerts.map((a) => a.ts)).toEqual(["300.1"]);
  expect(alerts[0]).toMatchObject({
    title: "Ada in #design",
    body: "@You can you look?",
  });
});

test("the channel badge counts unread mentions since you last read it", () => {
  const conversations: Conversation[] = [
    { id: "C1", name: "design", kind: "channel", unread: true },
    { id: "C2", name: "eng", kind: "channel" },
  ];
  const items = [
    mention("C1", "300.1"),
    mention("C1", "100.1"),
    mention("C1", "310.1", "290.1"),
    mention("C2", "400.1"),
  ];
  expect(mentionCounts(items, conversations, { C1: "200" })).toEqual(
    new Map([["C1", 1]]),
  );
});

test("banner text is plain and short", () => {
  expect(plainText("see <https://x.test|the doc> and <#C1>")).toBe(
    "see the doc and #C1",
  );
  expect(plainText("x".repeat(200), 10)).toHaveLength(10);
});
