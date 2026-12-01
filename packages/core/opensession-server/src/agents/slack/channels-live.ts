import { z } from "zod";
import { broadcastToAll } from "../../server/ws-hub";
import { noteConversationActivity } from "./conversations";

/**
 * Live Channels. Slack's events for a conversation (a message, an edit or
 * delete, a reaction) reach the app's event endpoint; this tells every open
 * Channels page which conversation changed, so it refreshes now rather than
 * at its next poll. The broadcast carries only the conversation id: each
 * page reads what changed with its own person's grant.
 *
 * Which conversations send events is the Slack app's configuration: the
 * bot's `message.*` subscriptions cover conversations the bot is in, and
 * events on behalf of users cover everything a signed-in person sees.
 */
const ConversationEvent = z.union([
  z.object({ type: z.literal("message"), channel: z.string() }),
  z.object({
    type: z.enum(["reaction_added", "reaction_removed"]),
    item: z.object({ channel: z.string() }),
  }),
]);

export function channelOfEvent(event: unknown): string | undefined {
  const parsed = ConversationEvent.safeParse(event);
  if (!parsed.success) return undefined;
  return "channel" in parsed.data
    ? parsed.data.channel
    : parsed.data.item.channel;
}

export function announceChannelActivity(event: unknown): void {
  const channel = channelOfEvent(event);
  if (!channel) return;
  noteConversationActivity(channel);
  broadcastToAll({ type: "slack_activity", channel });
}
