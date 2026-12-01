import { expect, test } from "bun:test";
import type { ChannelMessage, Conversation } from "./api/slack-channels";
import {
  UNREAD_MESSAGES_LIMIT,
  stepUnread,
  unreadConversations,
  unreadMessages,
} from "./channel-unreads-model";

const conversation = (
  id: string,
  latestTs: string,
  unread = true,
): Conversation => ({ id, name: id, kind: "channel", unread, latestTs });
const message = (ts: string): ChannelMessage => ({
  ts,
  text: `at ${ts}`,
  userName: "Ada",
  isBot: false,
});

test("unread conversations leave out read and hidden ones, newest first", () => {
  const list = [
    conversation("C1", "10.0"),
    conversation("C2", "30.0"),
    conversation("C3", "20.0", false),
    conversation("C4", "40.0"),
  ];
  expect(unreadConversations(list, new Set(["C4"])).map((c) => c.id)).toEqual([
    "C2",
    "C1",
  ]);
});

test("new messages are those after the read mark, oldest first", () => {
  const all = [message("3.0"), message("1.0"), message("2.0")];
  expect(unreadMessages(all, "1.0").messages.map((m) => m.ts)).toEqual([
    "2.0",
    "3.0",
  ]);
  // A mark past everything falls back to Slack's count.
  expect(unreadMessages(all, "9.0", 2).messages.map((m) => m.ts)).toEqual([
    "2.0",
    "3.0",
  ]);
  expect(unreadMessages(all, undefined).messages.map((m) => m.ts)).toEqual([
    "3.0",
  ]);
});

test("a long backlog shows its newest messages and counts the rest", () => {
  const all = Array.from({ length: UNREAD_MESSAGES_LIMIT + 4 }, (_, i) =>
    message(`${i + 1}.0`),
  );
  const slice = unreadMessages(all, "0.5");
  expect(slice.messages).toHaveLength(UNREAD_MESSAGES_LIMIT);
  expect(slice.more).toBe(4);
});

test("J and K step through the list and stop at its ends", () => {
  const ids = ["a", "b", "c"];
  expect(stepUnread(ids, undefined, 1)).toBe("a");
  expect(stepUnread(ids, "a", 1)).toBe("b");
  expect(stepUnread(ids, "c", 1)).toBe("c");
  expect(stepUnread(ids, "a", -1)).toBe("a");
  expect(stepUnread([], "a", 1)).toBeUndefined();
});
