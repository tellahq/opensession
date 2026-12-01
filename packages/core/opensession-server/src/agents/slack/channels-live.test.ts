import { describe, expect, test } from "bun:test";
import { channelOfEvent } from "./channels-live";

describe("channelOfEvent", () => {
  test("a message, edit or delete names its conversation", () => {
    expect(channelOfEvent({ type: "message", channel: "C1", ts: "1" })).toBe(
      "C1",
    );
    expect(
      channelOfEvent({
        type: "message",
        subtype: "message_changed",
        channel: "D2",
      }),
    ).toBe("D2");
  });

  test("a reaction names the conversation of its message", () => {
    expect(
      channelOfEvent({
        type: "reaction_added",
        item: { type: "message", channel: "G3", ts: "1" },
      }),
    ).toBe("G3");
  });

  test("other events name none", () => {
    expect(channelOfEvent({ type: "app_mention" })).toBeUndefined();
    expect(channelOfEvent({ type: "message" })).toBeUndefined();
    expect(channelOfEvent(null)).toBeUndefined();
  });
});
