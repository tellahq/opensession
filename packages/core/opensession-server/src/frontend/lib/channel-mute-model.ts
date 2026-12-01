// What a conversation tells you about, as Slack's per-channel notification
// setting: everything, only mentions of you, or nothing (muted). Slack does
// not let apps read or set its own, so this is Open Session's.
import { z } from "zod";

export type MuteLevel = "all" | "mentions" | "nothing";

export const MUTE_LEVELS: readonly { id: MuteLevel; label: string }[] = [
  { id: "all", label: "All new messages" },
  { id: "mentions", label: "Mentions only" },
  { id: "nothing", label: "Nothing (mute)" },
];

const stored = z.array(z.tuple([z.string(), z.enum(["mentions", "nothing"])]));

function parseJson(raw: string) {
  try {
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

/** The stored pairs as a map; only the levels that differ from "all". */
export function decodeMutes(
  raw: string | null | undefined,
): Map<string, MuteLevel> | null {
  const parsed = stored.safeParse(parseJson(raw ?? ""));
  return parsed.success ? new Map(parsed.data) : null;
}

export function encodeMutes(mutes: ReadonlyMap<string, MuteLevel>): string {
  return JSON.stringify([...mutes].filter(([, level]) => level !== "all"));
}

export function muteOf(
  mutes: ReadonlyMap<string, MuteLevel>,
  id: string,
): MuteLevel {
  return mutes.get(id) ?? "all";
}

/** Whether new messages here light the sidebar and the Channels dot. */
export function lightsUp(level: MuteLevel): boolean {
  return level === "all";
}

/** Whether a mention of you here still notifies and badges. */
export function mentionsCount(level: MuteLevel): boolean {
  return level !== "nothing";
}
