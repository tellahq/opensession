// "Open at this message": a search result asks the conversation it opens
// to scroll to one message and mark it for a moment. The request waits here
// until that message list mounts and takes it.

const pending = new Map<string, string>();
/** Message lists already showing, told when a jump for them arrives. */
const listeners = new Set<(key: string) => void>();

/** A mounted message list hears of jumps asked for while it shows. */
export function onJump(listener: (key: string) => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** The key a message list answers to: a channel, or a thread in it. */
export function jumpKey(channelId: string, thread?: string): string {
  return thread ? `${channelId}:${thread}` : channelId;
}

export function requestJump(key: string, ts: string): void {
  pending.set(key, ts);
  for (const listener of listeners) listener(key);
}

/** The message to open `key` at, once: taking it clears it. */
export function takeJump(key: string): string | undefined {
  const ts = pending.get(key);
  pending.delete(key);
  return ts;
}

/** Whether to load an older page to reach `ts`: it is older than every
 *  loaded message, there is more, and the budget of pages is not spent. */
export function needsOlder(
  loaded: readonly { ts: string }[],
  ts: string,
  hasMore: boolean,
  pagesLeft: number,
): boolean {
  if (!hasMore || pagesLeft <= 0 || !loaded.length) return false;
  if (loaded.some((m) => m.ts === ts)) return false;
  return Number(ts) < Number(loaded[0]!.ts);
}

/** Where a jump lands among the loaded messages: the message itself, or
 *  for a jump to a date, the first message at or after it. */
export function landingTs(
  loaded: readonly { ts: string }[],
  ts: string,
): string | undefined {
  if (loaded.some((m) => m.ts === ts)) return ts;
  return loaded.find((m) => Number(m.ts) >= Number(ts))?.ts;
}

/** A day's start as a Slack ts. */
export function dayTs(date: Date): string {
  const day = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  return `${Math.floor(day.getTime() / 1000)}.000000`;
}

/** Slack's Jump to choices on a day divider. */
export function jumpPresets(now = new Date()): { label: string; ts: string }[] {
  const ago = (days: number) => {
    const d = new Date(now);
    d.setDate(d.getDate() - days);
    return dayTs(d);
  };
  return [
    { label: "Yesterday", ts: ago(1) },
    { label: "Last week", ts: ago(7) },
    { label: "Last month", ts: ago(30) },
    { label: "The very beginning", ts: "1.000000" },
  ];
}
