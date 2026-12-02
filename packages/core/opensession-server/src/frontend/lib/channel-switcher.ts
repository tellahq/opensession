// The quick switcher's view of Slack conversations: the command palette
// lists them, and Option+Up/Down steps through them in sidebar order.

import type { Conversation } from "./api/slack-channels";

export interface SwitcherEntry {
  id: string;
  /** `#name` for a channel, the name for a person or group. */
  label: string;
  description: string;
  keywords: string[];
}

const KIND_WORDS: Record<Conversation["kind"], string> = {
  channel: "Channel",
  private: "Private channel",
  dm: "Direct message",
  group: "Group message",
};

/** Every conversation as a palette row, unread first, then by name. */
export function switcherEntries(
  conversations: readonly Conversation[],
): SwitcherEntry[] {
  return [...conversations]
    .sort(
      (a, b) =>
        Number(!!b.unread) - Number(!!a.unread) || a.name.localeCompare(b.name),
    )
    .map((c) => {
      const direct = c.kind === "dm" || c.kind === "group";
      return {
        id: c.id,
        label: direct ? c.name : `#${c.name}`,
        description: c.unread
          ? `${KIND_WORDS[c.kind]}, unread`
          : KIND_WORDS[c.kind],
        keywords: [
          "slack",
          c.name,
          ...(direct ? ["dm", "message"] : ["channel"]),
        ],
      };
    });
}

/**
 * The conversation `step` places from `current` in `order` (the sidebar's
 * visible order), wrapping around; the first one when nothing is open.
 */
export function stepConversation(
  order: readonly string[],
  current: string | undefined,
  step: 1 | -1,
): string | undefined {
  if (!order.length) return undefined;
  const at = current ? order.indexOf(current) : -1;
  if (at < 0) return step > 0 ? order[0] : order.at(-1);
  return order[(at + step + order.length) % order.length];
}

/**
 * Slack's Option+Shift+Up and Down: the nearest unread conversation above or
 * below `current` in `order`, wrapping around, never `current` itself.
 */
export function stepUnreadConversation(
  order: readonly string[],
  unread: ReadonlySet<string>,
  current: string | undefined,
  step: 1 | -1,
): string | undefined {
  const at = current ? order.indexOf(current) : -1;
  const start = at < 0 ? (step > 0 ? -1 : order.length) : at;
  for (let i = 1; i <= order.length; i += 1) {
    const id = order[(start + step * i + order.length * 2) % order.length];
    if (id && id !== current && unread.has(id)) return id;
  }
  return undefined;
}
