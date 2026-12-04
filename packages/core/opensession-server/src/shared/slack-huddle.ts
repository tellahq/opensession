import { z } from "zod";

/**
 * A huddle as a channel shows it: Slack posts a `huddle_thread` message
 * when a huddle starts, and its `room` says when it began and ended and
 * who joined. Read with a loose schema: anything missing leaves it out.
 */
export interface HuddleRoom {
  /** When it started, in Unix seconds. */
  startedAt: number;
  /** When it ended; absent while it is still going. */
  endedAt?: number;
  /** Everyone who joined, as Slack user ids, in the order they came. */
  people: string[];
}

const Room = z.object({
  date_start: z.number().positive(),
  date_end: z.number().optional(),
  has_ended: z.boolean().optional(),
  participant_history: z.array(z.string()).optional(),
  participants: z.array(z.string()).optional(),
});

export function huddleRoomOf(room: unknown): HuddleRoom | undefined {
  const parsed = Room.safeParse(room);
  if (!parsed.success) return undefined;
  const r = parsed.data;
  const people = [
    ...new Set([...(r.participant_history ?? []), ...(r.participants ?? [])]),
  ];
  const huddle: HuddleRoom = { startedAt: r.date_start, people };
  const ended = r.has_ended || (r.date_end ?? 0) > 0;
  if (ended && r.date_end && r.date_end >= r.date_start)
    huddle.endedAt = r.date_end;
  else if (ended) huddle.endedAt = r.date_start;
  return huddle;
}

/** "32 min", "1 hr 5 min", or "Under a minute", as the card reads. */
export function huddleLength(startedAt: number, endedAt: number): string {
  const minutes = Math.round((endedAt - startedAt) / 60);
  if (minutes < 1) return "Under a minute";
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  if (!hours) return `${minutes} min`;
  return rest ? `${hours} hr ${rest} min` : `${hours} hr`;
}
