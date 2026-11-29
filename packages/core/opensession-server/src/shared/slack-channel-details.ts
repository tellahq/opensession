// A channel's details panel: what it is for and who is in it.
import { z } from "zod";

export interface ChannelMember {
  id: string;
  name: string;
  image?: string;
}

export interface ChannelDetails {
  topic: string;
  purpose: string;
  /** Unix seconds. */
  created?: number;
  members: ChannelMember[];
  memberCount: number;
  /** Slack listed more members than the panel reads. */
  truncated: boolean;
}

/** Set a channel's topic or description. */
export const ChannelTextBody = z.object({
  field: z.enum(["topic", "purpose"]),
  value: z.string().max(250),
});
export type ChannelTextBody = z.infer<typeof ChannelTextBody>;

/** Members as the panel lists them: by name, `self` first. */
export function sortMembers(
  members: readonly ChannelMember[],
  self?: string,
): ChannelMember[] {
  return [...members].sort(
    (a, b) =>
      Number(b.id === self) - Number(a.id === self) ||
      a.name.localeCompare(b.name),
  );
}

/** The members whose name contains `query`. */
export function filterMembers(
  members: readonly ChannelMember[],
  query: string,
): ChannelMember[] {
  const q = query.trim().replace(/^@/, "").toLowerCase();
  return q
    ? members.filter((m) => m.name.toLowerCase().includes(q))
    : [...members];
}
