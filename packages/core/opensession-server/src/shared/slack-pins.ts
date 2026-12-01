// A channel's bookmarks and pinned messages, as its details panel shows them.

export interface ChannelBookmark {
  id: string;
  title: string;
  link: string;
  /** The site's icon, when Slack has one. */
  icon?: string;
}

/** One bookmark from bookmarks.list, or null for one that is not a link. */
export function bookmarkView(raw: unknown): ChannelBookmark | null {
  if (!raw || typeof raw !== "object") return null;
  const b = raw as Record<string, unknown>;
  const link = typeof b.link === "string" ? b.link : "";
  if (!/^https?:\/\//.test(link)) return null;
  const out: ChannelBookmark = {
    id: String(b.id ?? link),
    title: typeof b.title === "string" && b.title.trim() ? b.title : link,
    link,
  };
  if (typeof b.icon_url === "string" && /^https:\/\//.test(b.icon_url))
    out.icon = b.icon_url;
  return out;
}

/** The pinned messages of a pins.list answer, newest pin first. */
export function pinnedMessages(items: unknown): unknown[] {
  if (!Array.isArray(items)) return [];
  return items
    .filter(
      (item) =>
        item &&
        typeof item === "object" &&
        (item as { type?: unknown }).type === "message" &&
        (item as { message?: unknown }).message,
    )
    .sort(
      (a, b) =>
        Number((b as { created?: number }).created ?? 0) -
        Number((a as { created?: number }).created ?? 0),
    )
    .map((item) => (item as { message: unknown }).message);
}
