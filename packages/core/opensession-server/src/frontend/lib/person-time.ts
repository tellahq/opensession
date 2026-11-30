import { clockOptions } from "./time";
// A person's local time on their profile card, as Slack words it.

/** "4:21 PM", the time now where `tz` is. Undefined for an unknown zone. */
export function localTime(tz: string, now = new Date()): string | undefined {
  try {
    return now.toLocaleTimeString([], {
      timeZone: tz,
      hour: "numeric",
      minute: "2-digit",
      ...clockOptions(),
    });
  } catch {
    return undefined;
  }
}

/** "3 hours ahead", "5.5 hours behind" or "" for the same time, from
 *  their offset and yours, both in seconds east of UTC. */
export function timeDifference(theirs: number, yours: number): string {
  const hours = (theirs - yours) / 3600;
  if (hours === 0) return "";
  const amount = Math.abs(hours);
  const unit = amount === 1 ? "hour" : "hours";
  return `${amount} ${unit} ${hours > 0 ? "ahead" : "behind"}`;
}

/** This browser's offset in seconds east of UTC. */
export function viewerOffset(now = new Date()): number {
  return -now.getTimezoneOffset() * 60;
}
