// Your own Slack status and presence: what the server takes, Slack's quick
// status choices, and when "Clear after" falls.
import { z } from "zod";
import type { SlackPerson } from "./slack-person";

/** Set your status. Empty text and emoji clear it. `expiresAt` is Unix
 *  seconds, 0 for never. */
export const StatusBody = z.object({
  text: z.string().trim().max(100),
  emoji: z
    .string()
    .regex(/^(:[a-z0-9_+'-]+:)?$/)
    .default(""),
  expiresAt: z.number().int().nonnegative().default(0),
});
export type StatusBody = z.input<typeof StatusBody>;

/** You as the Channels sidebar shows you: your card, whether you set
 *  yourself away, and when your status clears (Unix seconds, 0 never). */
export interface SlackSelf {
  person: SlackPerson;
  away: boolean;
  statusCode: string;
  statusExpiresAt: number;
  /** When your paused notifications resume (Unix seconds), 0 when they
   *  aren't paused. Absent from servers that predate it. */
  pausedUntil?: number;
}

const DndInfo = z.object({
  ok: z.literal(true),
  dnd_enabled: z.boolean().optional(),
  next_dnd_start_ts: z.number().optional(),
  next_dnd_end_ts: z.number().optional(),
  snooze_enabled: z.boolean().optional(),
  snooze_endtime: z.number().optional(),
});

/** When Slack's Do Not Disturb (a snooze or your schedule) lets
 *  notifications through again, from a dnd.info reply. 0 when it isn't on
 *  now or the reply can't be read. */
export function dndPausedUntil(raw: unknown, nowSeconds: number): number {
  const info = DndInfo.safeParse(raw);
  if (!info.success) return 0;
  const dnd = info.data;
  const snooze =
    dnd.snooze_enabled && (dnd.snooze_endtime ?? 0) > nowSeconds
      ? (dnd.snooze_endtime ?? 0)
      : 0;
  const start = dnd.next_dnd_start_ts ?? 0;
  const end = dnd.next_dnd_end_ts ?? 0;
  const scheduled =
    dnd.dnd_enabled && start <= nowSeconds && end > nowSeconds ? end : 0;
  return Math.max(snooze, scheduled);
}

/** Away, or back to Slack's automatic presence. */
export const PresenceBody = z.object({ away: z.boolean() });

export type ClearAfter = "never" | "30m" | "1h" | "4h" | "today" | "week";

export const CLEAR_AFTER: readonly { id: ClearAfter; label: string }[] = [
  { id: "never", label: "Don't clear" },
  { id: "30m", label: "30 minutes" },
  { id: "1h", label: "1 hour" },
  { id: "4h", label: "4 hours" },
  { id: "today", label: "Today" },
  { id: "week", label: "This week" },
];

export interface StatusPreset {
  emoji: string;
  /** The emoji as Slack names it. */
  code: string;
  text: string;
  clearAfter: ClearAfter;
}

/** Slack's suggested statuses. */
export const STATUS_PRESETS: readonly StatusPreset[] = [
  {
    emoji: "📅",
    code: ":spiral_calendar_pad:",
    text: "In a meeting",
    clearAfter: "1h",
  },
  { emoji: "🚌", code: ":bus:", text: "Commuting", clearAfter: "30m" },
  {
    emoji: "🤒",
    code: ":face_with_thermometer:",
    text: "Out sick",
    clearAfter: "today",
  },
  {
    emoji: "🌴",
    code: ":palm_tree:",
    text: "Vacationing",
    clearAfter: "never",
  },
  {
    emoji: "🏡",
    code: ":house_with_garden:",
    text: "Working remotely",
    clearAfter: "today",
  },
];

/** When a status set now with `clearAfter` ends, in Unix seconds; 0 never.
 *  "Today" ends at midnight, "This week" at the end of Sunday. */
export function statusExpiration(
  clearAfter: ClearAfter,
  now = new Date(),
): number {
  const seconds = Math.floor(now.getTime() / 1000);
  const endOfDay = (days: number) => {
    const d = new Date(now);
    d.setDate(d.getDate() + days);
    d.setHours(23, 59, 59, 0);
    return Math.floor(d.getTime() / 1000);
  };
  switch (clearAfter) {
    case "never":
      return 0;
    case "30m":
      return seconds + 30 * 60;
    case "1h":
      return seconds + 60 * 60;
    case "4h":
      return seconds + 4 * 60 * 60;
    case "today":
      return endOfDay(0);
    case "week":
      return endOfDay((7 - now.getDay()) % 7);
  }
}

/** Slack's refusal to change your status or presence, in one sentence. */
export function statusError(error?: string): string {
  if (error === "missing_scope")
    return "Reconnect Slack in Settings, Connections to set your status";
  if (error === "invalid_profile" || error === "profile_set_failed")
    return "Slack didn't accept that status";
  if (error === "ratelimited") return "Slack is busy, try again in a minute";
  return "Couldn't update your status";
}
