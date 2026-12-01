import { expect, test } from "bun:test";
import type { ChannelMessage } from "./api/slack-channels";
import { withPin } from "./channel-pin-overrides";

const message: ChannelMessage = {
  ts: "1.0",
  text: "hi",
  userName: "Ada",
  isBot: false,
};

test("a pin changed here shows before Slack is read again", () => {
  expect(withPin(message, new Map())).toBe(message);
  expect(withPin(message, new Map([["1.0", true]])).pinned).toBe(true);
  const pinned = { ...message, pinned: true };
  expect(withPin(pinned, new Map([["1.0", false]])).pinned).toBeUndefined();
  expect(withPin(pinned, new Map([["1.0", true]]))).toBe(pinned);
});
