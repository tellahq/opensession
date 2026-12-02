// Pin to channel and Remind me about this: what the server takes, and when
// the quick reminder choices fall.
import { z } from "zod";

const Ts = z.string().regex(/^\d+\.\d+$/);

/** Pin a message, or take its pin off. */
export const PinBody = z.object({ ts: Ts, unpin: z.boolean().default(false) });
export type PinBody = z.input<typeof PinBody>;

/** Be reminded of a message at `at` (Unix seconds). */
export const RemindBody = z.object({ ts: Ts, at: z.number().int().positive() });
export type RemindBody = z.input<typeof RemindBody>;

export interface ReminderPreset {
  label: string;
  /** Unix seconds. */
  at: number;
}

/** Slack's Remind me choices: in 20 minutes, 1 hour, 3 hours, tomorrow at
 *  9 and next Monday at 9. */
export function reminderPresets(now = new Date()): ReminderPreset[] {
  const seconds = Math.floor(now.getTime() / 1000);
  const atNine = (days: number) => {
    const d = new Date(now);
    d.setDate(d.getDate() + days);
    d.setHours(9, 0, 0, 0);
    return Math.floor(d.getTime() / 1000);
  };
  const toMonday = (8 - now.getDay()) % 7 || 7;
  return [
    { label: "In 20 minutes", at: seconds + 20 * 60 },
    { label: "In 1 hour", at: seconds + 60 * 60 },
    { label: "In 3 hours", at: seconds + 3 * 60 * 60 },
    { label: "Tomorrow", at: atNine(1) },
    { label: "Next week", at: atNine(toMonday === 1 ? 8 : toMonday) },
  ];
}

/** The reminder's text: who wrote what, and the link that opens it. */
export function reminderText(
  author: string,
  text: string,
  permalink: string,
): string {
  const words = text.replace(/\s+/g, " ").trim();
  const short = words.length > 80 ? `${words.slice(0, 79)}…` : words;
  return short
    ? `Message from ${author}: "${short}" ${permalink}`
    : `Message from ${author} ${permalink}`;
}

/** Slack's refusal to pin or remind, in one sentence. */
export function messageActionError(
  action: "pin" | "remind",
  error?: string,
): string {
  if (error === "missing_scope")
    return action === "pin"
      ? "Reconnect Slack in Settings, Connections to pin from here"
      : "Reconnect Slack in Settings, Connections to set reminders from here";
  if (error === "not_in_channel") return "Join the channel first";
  if (error === "too_many_pins") return "This channel has too many pins";
  if (error === "cannot_parse") return "Pick a time in the future";
  return action === "pin"
    ? "Couldn't pin the message"
    : "Couldn't set the reminder";
}
