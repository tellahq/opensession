import { expect, test } from "bun:test";
import { channelEventText } from "./slack-channel-event";

test("channel events read as Slack prints them", () => {
  expect(
    channelEventText({
      subtype: "channel_name",
      old_name: "design-old",
      name: "design",
    }),
  ).toBe("renamed the channel from #design-old to #design");
  expect(
    channelEventText({ subtype: "channel_topic", topic: "Crit on Thursday" }),
  ).toBe("set the channel topic: Crit on Thursday");
  expect(channelEventText({ subtype: "channel_purpose", purpose: "" })).toBe(
    "cleared the channel description",
  );
  expect(channelEventText({ subtype: "group_archive" })).toBe(
    "archived the channel",
  );
});

test("anything else is no channel event", () => {
  expect(channelEventText({ subtype: "channel_join" })).toBeUndefined();
  expect(channelEventText({ text: "hi" })).toBeUndefined();
  expect(channelEventText(null)).toBeUndefined();
});
