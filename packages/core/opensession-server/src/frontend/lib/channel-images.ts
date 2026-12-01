// The images a Slack message shares, in the order it shows them: what the
// image viewer pages through.
import type { ChannelMessage, MessageFile } from "./api/slack-channels";

export function messageImages(message: ChannelMessage): MessageFile[] {
  return (message.files ?? []).filter((file) => !file.video && !!file.thumb);
}

/** `index` moved by `step`, wrapping around `count` images. */
export function stepImage(index: number, step: number, count: number): number {
  if (count < 1) return 0;
  return (((index + step) % count) + count) % count;
}
