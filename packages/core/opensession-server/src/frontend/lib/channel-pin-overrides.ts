// Pins changed in this view show at once, before Slack is read again.
import type { ChannelMessage } from "./api/slack-channels";

/** The message as pinned or unpinned here, or as Slack last said. */
export function withPin(
  message: ChannelMessage,
  overrides: ReadonlyMap<string, boolean>,
): ChannelMessage {
  const pinned = overrides.get(message.ts);
  if (pinned === undefined || pinned === !!message.pinned) return message;
  const next: ChannelMessage = { ...message };
  if (pinned) next.pinned = true;
  else delete next.pinned;
  return next;
}
