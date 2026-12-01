import { expect, test } from "bun:test";
import type { ChannelMessage } from "./api/slack-channels";
import { messageImages, stepImage } from "./channel-images";

test("the viewer pages through a message's images only", () => {
  const message: ChannelMessage = {
    ts: "1.0",
    text: "",
    userName: "Ada",
    isBot: false,
    files: [
      { name: "a.png", thumb: "/a" },
      { name: "clip.mp4", video: "/v", thumb: "/p" },
      { name: "notes.pdf", preview: "/n" },
      { name: "b.png", thumb: "/b" },
    ],
  };
  expect(messageImages(message).map((f) => f.name)).toEqual(["a.png", "b.png"]);
  expect(stepImage(0, -1, 2)).toBe(1);
  expect(stepImage(1, 1, 2)).toBe(0);
  expect(stepImage(0, 1, 0)).toBe(0);
});
