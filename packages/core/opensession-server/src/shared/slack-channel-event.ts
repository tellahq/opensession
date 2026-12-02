import { z } from "zod";

/**
 * What a channel's own events say, as Slack prints them after the person's
 * name: a rename, a new topic or description, archiving. Each is one dim
 * line in the conversation. Joins have their own line, which folds runs.
 */
export const CHANNEL_EVENT_SUBTYPES = new Set([
  "channel_name",
  "channel_topic",
  "channel_purpose",
  "channel_archive",
  "channel_unarchive",
  "group_name",
  "group_topic",
  "group_purpose",
  "group_archive",
  "group_unarchive",
]);

const Event = z.object({
  subtype: z.string(),
  name: z.string().optional(),
  old_name: z.string().optional(),
  topic: z.string().optional(),
  purpose: z.string().optional(),
});

/** The line after the name, or undefined when this is no channel event. */
export function channelEventText(message: unknown): string | undefined {
  const parsed = Event.safeParse(message);
  if (!parsed.success) return undefined;
  const m = parsed.data;
  const kind = m.subtype.replace(/^group_/, "channel_");
  if (!CHANNEL_EVENT_SUBTYPES.has(m.subtype)) return undefined;
  switch (kind) {
    case "channel_name":
      return m.old_name && m.name
        ? `renamed the channel from #${m.old_name} to #${m.name}`
        : "renamed the channel";
    case "channel_topic":
      return m.topic
        ? `set the channel topic: ${m.topic}`
        : "cleared the channel topic";
    case "channel_purpose":
      return m.purpose
        ? `set the channel description: ${m.purpose}`
        : "cleared the channel description";
    case "channel_archive":
      return "archived the channel";
    case "channel_unarchive":
      return "unarchived the channel";
    default:
      return undefined;
  }
}
