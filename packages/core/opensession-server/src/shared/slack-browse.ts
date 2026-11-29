// Browse channels: every public channel in the workspace, as the web lists
// them, and how a typed filter ranks them. Shared by the server (demo data)
// and the web (filtering).

export interface BrowseChannel {
  id: string;
  name: string;
  purpose: string;
  memberCount: number;
  /** The person is in it. */
  member: boolean;
}

/**
 * `channels` that match `query`, best first: a name that starts with it,
 * then a name that contains it, then a purpose that does. Ties go to the
 * bigger channel, then the name. An empty query lists every channel that way.
 */
export function rankChannels(
  channels: readonly BrowseChannel[],
  query: string,
): BrowseChannel[] {
  const q = query.trim().replace(/^#/, "").toLowerCase();
  const rank = (channel: BrowseChannel): number => {
    if (!q) return 0;
    const name = channel.name.toLowerCase();
    if (name.startsWith(q)) return 0;
    if (name.includes(q)) return 1;
    if (channel.purpose.toLowerCase().includes(q)) return 2;
    return -1;
  };
  return channels
    .map((channel) => ({ channel, rank: rank(channel) }))
    .filter((entry) => entry.rank >= 0)
    .sort(
      (a, b) =>
        a.rank - b.rank ||
        b.channel.memberCount - a.channel.memberCount ||
        a.channel.name.localeCompare(b.channel.name),
    )
    .map((entry) => entry.channel);
}
