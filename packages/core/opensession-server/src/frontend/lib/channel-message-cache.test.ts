import { describe, expect, test } from "bun:test";
import type { ChannelMessage } from "./api/slack-channels";
import {
  cachedConversation,
  conversationKey,
  pendingMessage,
  rememberConversation,
} from "./channel-message-cache";

const page = (ts: string) => ({
  messages: [{ ts, userName: "Ada", text: "hi", isBot: false }],
  hasMore: false,
  asUser: true,
  at: Date.now(),
});

describe("channel message cache", () => {
  test("a thread is kept apart from its conversation", () => {
    expect(conversationKey("C1")).toBe("C1");
    expect(conversationKey("C1", "1.0")).toBe("C1/1.0");
  });

  test("keeps the most recent 40, dropping the least recently seen", () => {
    for (let i = 0; i < 41; i++) rememberConversation(`K${i}`, page(`${i}`));
    expect(cachedConversation("K0")).toBeUndefined();
    expect(cachedConversation("K40")?.messages[0]?.ts).toBe("40");
    // Seen again: no longer the oldest.
    rememberConversation("K1", page("1"));
    rememberConversation("K41", page("41"));
    expect(cachedConversation("K1")).toBeDefined();
    expect(cachedConversation("K2")).toBeUndefined();
  });

  test("a pending message borrows the sender from their last message", () => {
    const shown: ChannelMessage[] = [
      {
        ts: "1.0",
        userId: "U1",
        userName: "Kent",
        avatarUrl: "/a.png",
        text: "earlier",
        isBot: false,
        mine: true,
      },
      { ts: "2.0", userName: "Ada", text: "reply", isBot: false },
    ];
    const pending = pendingMessage("hello", shown, [
      new File(["x"], "notes.txt"),
    ]);
    expect(pending).toMatchObject({
      userId: "U1",
      userName: "Kent",
      avatarUrl: "/a.png",
      text: "hello",
      mine: true,
      pending: true,
      files: [{ name: "notes.txt" }],
    });
    expect(Number(pending.ts)).toBeGreaterThan(2);
    expect(pendingMessage("x", [], []).userName).toBe("You");
  });
});
