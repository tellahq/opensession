import { expect, mock, test } from "bun:test";
import type { ConversationsPayload } from "./api/slack-channels";

const answers: ConversationsPayload[] = [];

mock.module("./api/slack-channels", () => ({
  fetchConversations: async () => {
    const next = answers.shift();
    if (!next) throw new Error("no answer");
    return structuredClone(next);
  },
}));

const { peekConversations, refreshConversations } =
  await import("./slack-conversations");

const payload = (unread: boolean): ConversationsPayload => ({
  connected: true,
  directMessages: true,
  conversations: [
    { id: "C1", name: "general", kind: "channel", unread },
    { id: "D1", name: "Alex", kind: "dm" },
  ],
});

test("an unchanged poll keeps the same conversations", async () => {
  answers.push(payload(false), payload(false));
  await refreshConversations();
  const first = peekConversations();
  await refreshConversations();
  expect(peekConversations()).toBe(first);
});

test("a changed poll replaces the conversations", async () => {
  answers.push(payload(false), payload(true));
  await refreshConversations();
  const first = peekConversations();
  await refreshConversations();
  expect(peekConversations()).not.toBe(first);
  expect(peekConversations()?.[0]?.unread).toBe(true);
});
