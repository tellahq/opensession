/**
 * Messages a session holds that no agent ever read. When a session's opening
 * run fails before its engine starts (workspace setup timed out, a setup
 * effect failed), the opening message sits in the transcript but no engine
 * session saw it, and the next run starts a fresh engine with only the new
 * prompt ("Continue where you left off"). That run would not know the task or
 * where the opening message's attachments were saved, so it gets them here.
 */

import type { TranscriptEntry } from "@tellahq/opensession-protocol/session";
import { stat } from "node:fs/promises";

/** Bound on the carried text, so one huge paste cannot swamp the prompt. */
const MAX_CARRIED_CHARS = 20_000;

export interface UnansweredAttachment {
  name: string;
  path: string;
}

/** The on-disk files a user entry carries: chips, plus images and videos the
 *  transcript parser turned into local media URLs. Inline `data:` images are
 *  not files and were never on disk. */
export function entryAttachments(
  entry: TranscriptEntry,
): UnansweredAttachment[] {
  const files: UnansweredAttachment[] = [...(entry.files ?? [])];
  for (const src of [...(entry.images ?? []), ...(entry.videos ?? [])]) {
    if (!src.startsWith("/media?")) continue;
    const path = new URLSearchParams(src.slice("/media?".length)).get("path");
    if (path) files.push({ name: path.slice(path.lastIndexOf("/") + 1), path });
  }
  return files;
}

/**
 * The context block for a fresh engine's first run when the transcript holds
 * user messages no run answered, or "" when there are none. `exists` reports
 * whether an attachment is still on disk, so a missing file is named as
 * missing instead of handed over as a dead path.
 */
export async function unansweredPromptsNote(
  entries: TranscriptEntry[],
  opts: {
    slackThread?: boolean;
    exists?: (path: string) => Promise<boolean>;
  } = {},
): Promise<string> {
  const exists =
    opts.exists ??
    ((path: string) =>
      stat(path).then(
        (info) => info.isFile(),
        () => false,
      ));
  const blocks: string[] = [];
  let missing = 0;
  for (const entry of entries) {
    const text = entry.content.trim();
    const attachments = entryAttachments(entry);
    if (!text && !attachments.length) continue;
    const lines: string[] = [];
    for (const file of attachments) {
      if (await exists(file.path)) lines.push(`- ${file.name}: ${file.path}`);
      else {
        missing++;
        lines.push(`- ${file.name}: no longer on disk`);
      }
    }
    blocks.push(
      [text, lines.length ? `Attached files:\n${lines.join("\n")}` : ""]
        .filter(Boolean)
        .join("\n\n"),
    );
  }
  if (!blocks.length) return "";
  let body = blocks.join("\n\n---\n\n");
  if (body.length > MAX_CARRIED_CHARS)
    body = `${body.slice(0, MAX_CARRIED_CHARS)}…`;
  const refetch =
    missing && opts.slackThread
      ? "\n\nFiles from this session's Slack thread can be fetched again with slack_download_file (opensession-slack)."
      : "";
  return (
    "Earlier messages in this session never reached an agent: the run meant to answer them failed before it started. " +
    "They are the start of this conversation, and the message after this block continues from them.\n\n" +
    `"""\n${body}\n"""${refetch}`
  );
}
