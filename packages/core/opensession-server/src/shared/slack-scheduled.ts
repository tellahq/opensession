// Scheduled messages: what Slack will send later, and when the web offers
// to send one.
import { z } from "zod";

export interface ScheduledMessage {
  id: string;
  channelId: string;
  /** Unix seconds. */
  postAt: number;
  /** The thread it will reply in. */
  threadTs?: string;
  /** Rendered for display (SlackText). */
  text: string;
}

/** Schedule a message: Slack takes a time up to 120 days out. */
export const ScheduleMessageBody = z.object({
  text: z.string().trim().min(1).max(40_000),
  postAt: z.number().int().positive(),
  thread_ts: z.string().optional(),
});
export type ScheduleMessageBody = z.infer<typeof ScheduleMessageBody>;

/** Cancel a scheduled message. */
export const CancelScheduledBody = z.object({
  channelId: z.string().min(1),
  id: z.string().min(1),
});

export interface SchedulePreset {
  label: string;
  /** Unix seconds. */
  at: number;
}

/** Slack's quick choices: in 30 minutes, tomorrow at 9, next Monday at 9.
 *  The label names the day; the menu shows the time beside it. */
export function schedulePresets(now = new Date()): SchedulePreset[] {
  const atNine = (days: number) => {
    const d = new Date(now);
    d.setDate(d.getDate() + days);
    d.setHours(9, 0, 0, 0);
    return Math.floor(d.getTime() / 1000);
  };
  const toMonday = (8 - now.getDay()) % 7 || 7;
  const presets: SchedulePreset[] = [
    {
      label: "In 30 minutes",
      at: Math.floor(now.getTime() / 1000) + 30 * 60,
    },
    { label: "Tomorrow", at: atNine(1) },
  ];
  // On a Sunday, Monday is tomorrow already.
  if (toMonday !== 1)
    presets.push({ label: "Next Monday", at: atNine(toMonday) });
  return presets;
}

/** "Today at 3:05 PM", "Tomorrow at 9:00 AM", or "Mon, Dec 7 at 9:00 AM". */
export function scheduledWhen(postAt: number, now = new Date()): string {
  const date = new Date(postAt * 1000);
  const time = date.toLocaleTimeString([], {
    hour: "numeric",
    minute: "2-digit",
  });
  const day = (d: Date) => new Date(d).setHours(0, 0, 0, 0);
  const days = Math.round((day(date) - day(now)) / 86_400_000);
  if (days === 0) return `Today at ${time}`;
  if (days === 1) return `Tomorrow at ${time}`;
  const label = date.toLocaleDateString([], {
    weekday: "short",
    month: "short",
    day: "numeric",
  });
  return `${label} at ${time}`;
}
