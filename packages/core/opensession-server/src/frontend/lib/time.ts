import type { TranscriptEntry } from "./types";

// toLocale*String with options builds a fresh Intl.DateTimeFormat per call,
// and these run for every bubble, turn and tool row a transcript mounts.
// Built once on first use, in the same default locale those calls used.
let clockFormat: Intl.DateTimeFormat | undefined;
// 12- or 24-hour clock, from Settings → Appearance → Time format ("System"
// resolves it from the time zone). Unset follows the browser's locale. lib/time-format-pref sets it at startup and on change.
let hourCycle: "h12" | "h23" | undefined;
let dayFormat: Intl.DateTimeFormat | undefined;
let dayYearFormat: Intl.DateTimeFormat | undefined;

/** The person's clock choice, to spread into any Intl or toLocale*String
 * options that show an hour. Empty when the locale decides. */
export function clockOptions(): Intl.DateTimeFormatOptions {
  return hourCycle ? { hourCycle } : {};
}

/** Switch every clock to 12-hour, 24-hour, or the locale's own (undefined). */
export function setClockHourCycle(next: "h12" | "h23" | undefined): void {
  if (next === hourCycle) return;
  hourCycle = next;
  clockFormat = undefined;
}

/** Very short relative time ("now", "5m", "3h", "2d", then a date). Used by
 * message labels and sidebar workspace rows; pair with a tooltip/title carrying
 * the full local time. */
export function shortTime(ts: string): string {
  const d = new Date(ts);
  if (Number.isNaN(+d)) return "";
  const s = (Date.now() - +d) / 1000;
  if (s < 60) return "now";
  if (s < 3600) return `${Math.floor(s / 60)}m`;
  if (s < 86400) return `${Math.floor(s / 3600)}h`;
  if (s < 7 * 86400) return `${Math.floor(s / 86400)}d`;
  return (dayFormat ??= new Intl.DateTimeFormat(undefined, {
    month: "short",
    day: "numeric",
  })).format(d);
}

/** The real wall-clock time behind a message, written out: "14:32" today,
 * "Yesterday at 09:05", "Jul 12 at 14:32", "Jul 12, 2025 at 14:32". The locale
 * picks 12h/24h; no seconds — a transcript reads in minutes, and durations are
 * the TurnFooter's job. Used by hover reveals and timestamp tooltips.
 *
 * Absolute only, deliberately: these strings render inside memoized bubbles
 * with stable entry refs, so a relative part ("5m ago") would freeze at
 * whatever it was when the bubble last rendered. Only the day part goes stale,
 * and only across midnight — the same tradeoff shortTime already makes. */
export function fullTime(ts: string, now: Date = new Date()): string {
  const d = new Date(ts);
  if (Number.isNaN(+d)) return "";
  clockFormat ??= new Intl.DateTimeFormat(undefined, {
    hour: "numeric",
    minute: "2-digit",
    ...clockOptions(),
  });
  const time = clockFormat.format(d);
  const midnight = (x: Date) =>
    new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
  const days = Math.round((midnight(now) - midnight(d)) / 86_400_000);
  // Today is the day you are reading in, so the clock alone says it.
  if (days === 0) return time;
  if (days === 1) return `Yesterday at ${time}`;
  const date =
    d.getFullYear() === now.getFullYear()
      ? (dayFormat ??= new Intl.DateTimeFormat(undefined, {
          month: "short",
          day: "numeric",
        })).format(d)
      : (dayYearFormat ??= new Intl.DateTimeFormat(undefined, {
          month: "short",
          day: "numeric",
          year: "numeric",
        })).format(d);
  return `${date} at ${time}`;
}

/** A duration, one unit at a time: "7s", "42s", "1m", "12m", "1h 4m", "2h".
 * Null under a second — there is nothing worth showing.
 *
 * Seconds are dropped the moment a minute is on the clock: past that they are
 * noise nobody reads, and on a live ticker they also make the string change
 * width every second. Hours keep their minutes, because rounding a 1h59m run
 * down to "1h" throws away an hour of it — the ratio seconds have to a minute
 * is the same, but a minute is not worth the same as an hour.
 *
 * Used by every duration in the UI: the sidebar's live run ticker, turn and
 * tool footers, automation and workflow run ledgers. Pair a live one with
 * `tabular-nums` so the digits don't jitter as they tick. */
export function formatDuration(ms: number): string | null {
  const secs = Math.round(ms / 1000);
  if (!Number.isFinite(secs) || secs < 1) return null;
  if (secs < 60) return `${secs}s`;
  const mins = Math.floor(secs / 60);
  if (mins < 60) return `${mins}m`;
  const hours = Math.floor(mins / 60);
  return mins % 60 ? `${hours}h ${mins % 60}m` : `${hours}h`;
}

/** How long a turn's work ran: from its first entry to the last one, or to
 * that one's tool result when it is a call. The "Worked for …" fold and the
 * answer's row under it both read this, so they never give two numbers. */
export function workSpan(
  items: readonly TranscriptEntry[],
  toolResults: ReadonlyMap<string, TranscriptEntry>,
): { ms: number; completedAt: string } | null {
  const first = items[0];
  const lastItem = items[items.length - 1];
  if (!first || !lastItem) return null;
  const lastResult = lastItem.toolUseId
    ? toolResults.get(lastItem.toolUseId)
    : undefined;
  const completedAt = (lastResult || lastItem).timestamp;
  return {
    ms: Date.parse(completedAt) - Date.parse(first.timestamp),
    completedAt,
  };
}

/** Live elapsed time since `fromMs`, for tickers that count a run up. Reads
 * "0s" rather than nothing at the very start, so the slot doesn't pop in. */
export function elapsedSince(
  fromMs: number,
  nowMs: number = Date.now(),
): string {
  return formatDuration(Math.max(0, nowMs - fromMs)) ?? "0s";
}

/** Coarse relative age for prewarming/papercuts status lines ("just now",
 * "5m ago", "3h ago", "2d ago"; "never" without a timestamp). */
export function warmAgo(iso?: string): string {
  if (!iso) return "never";
  const mins = Math.max(0, Math.round((Date.now() - Date.parse(iso)) / 60_000));
  if (mins < 1) return "just now";
  if (mins < 60) return `${mins}m ago`;
  const hours = Math.round(mins / 60);
  if (hours < 48) return `${hours}h ago`;
  return `${Math.round(hours / 24)}d ago`;
}
