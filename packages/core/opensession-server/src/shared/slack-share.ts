// Forwarding a message and creating a channel: the request shapes and the
// small rules Slack applies to them.
import { z } from "zod";

/** Forward the message at `ts` in `from` to another conversation. */
export const ForwardBody = z.object({
  from: z.string().min(1),
  ts: z.string().regex(/^\d+\.\d+$/),
  comment: z.string().max(4000).default(""),
});
export type ForwardBody = z.input<typeof ForwardBody>;

/** Slack's forward: your note, then the message's link, which Slack shows
 *  as the original message under it. */
export function forwardText(comment: string, permalink: string): string {
  const note = comment.trim();
  return note ? `${note}\n${permalink}` : permalink;
}

/** Create a channel. */
export const CreateChannelBody = z.object({
  name: z.string().min(1).max(80),
  private: z.boolean().default(false),
});
export type CreateChannelBody = z.input<typeof CreateChannelBody>;

/** What you type as Slack would name it: lowercase, spaces and dots to
 *  hyphens, nothing but letters, numbers, hyphens and underscores, at most
 *  80 characters. */
export function slackChannelName(input: string): string {
  return input
    .toLowerCase()
    .replace(/^#/, "")
    .replace(/[\s.]+/g, "-")
    .replace(/[^\p{L}\p{N}_-]/gu, "")
    .replace(/-{2,}/g, "-")
    .slice(0, 80);
}

/** Why `name` (already through slackChannelName) can't be used, or null. */
export function channelNameProblem(
  name: string,
  taken: readonly string[] = [],
): string | null {
  if (!name.replace(/[-_]/g, "")) return "Give it a name";
  if (taken.includes(name)) return "That name is taken";
  return null;
}
