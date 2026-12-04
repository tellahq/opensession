/**
 * Messages a session holds that no agent ever read. When a session's opening
 * run fails before its engine starts (workspace setup timed out, a setup
 * effect failed), the opening message sits in the transcript but no engine
 * session saw it, and the next run starts a fresh engine with only the new
 * prompt ("Continue where you left off"). That run would know neither the
 * task nor its attachments, so it gets them back here: the text as a note,
 * the files as the turn's attachments (so a Sandbox or Runner host receives
 * copies like any attachment) and inline screenshots as the turn's images.
 */

import type { TranscriptEntry } from "@tellahq/opensession-protocol/session";
import type { StagedAttachment } from "./prompt-attachments";
import type { ImageInput } from "./run-events";
import { isSessionUploadFile } from "./uploads";

/** Bound on the carried text, so one huge paste cannot swamp the prompt. */
const MAX_CARRIED_CHARS = 20_000;

/** The on-disk files a user entry carries: chips, plus images and videos the
 *  transcript parser turned into local media URLs. */
export function entryAttachments(entry: TranscriptEntry): StagedAttachment[] {
  const files: StagedAttachment[] = [...(entry.files ?? [])];
  for (const src of [...(entry.images ?? []), ...(entry.videos ?? [])]) {
    if (!src.startsWith("/media?")) continue;
    const path = new URLSearchParams(src.slice("/media?".length)).get("path");
    if (path) files.push({ name: path.slice(path.lastIndexOf("/") + 1), path });
  }
  return files;
}

/** Images a user entry carried inline (Slack intake's small screenshots),
 *  which the transcript keeps as `data:` URLs. */
export function entryInlineImages(entry: TranscriptEntry): ImageInput[] {
  const images: ImageInput[] = [];
  for (const src of entry.images ?? []) {
    const match = src.match(/^data:(image\/[^;]+);base64,(.+)$/s);
    if (match) images.push({ mediaType: match[1]!, data: match[2]! });
  }
  return images;
}

export interface RecoveredPrompts {
  /** Context for the turn's prompt, "" when nothing was left unanswered. */
  note: string;
  /** Attachments still on disk, for the turn's attachment list. */
  attachments: StagedAttachment[];
  /** Inline images, within `maxImages`, for the turn's image input. */
  images: ImageInput[];
}

/**
 * Recover the user messages no run answered. `exists` reports whether an
 * attachment is still on disk, so a missing file is named as missing rather
 * than handed over as a dead path.
 */
export async function recoverUnansweredPrompts(
  entries: TranscriptEntry[],
  opts: {
    slackThread?: boolean;
    /** Room left in the turn's image input. */
    maxImages?: number;
    /** The session whose uploads folder recovered paths must be in. */
    sessionId?: string;
    /** Whether a path is a file the server staged for this session
     *  (default: inside `sessionId`'s uploads folder). */
    exists?: (path: string) => Promise<boolean>;
    /**
     * Where the agent can open a recovered file when it does not work on this
     * machine. Undefined: the file rides the turn's attachments (a remote host
     * gets a copy within its payload budget, a local one reads the path).
     * A path: the file was put there (a Sandbox copy). An error: it cannot be
     * reached from where the agent works (a Runner), so no path is given.
     */
    locate?: (
      file: StagedAttachment,
    ) => Promise<{ path: string } | { error: string } | undefined>;
  } = {},
): Promise<RecoveredPrompts> {
  // A path recovered from transcript text is only a claim: the opening
  // line's text is the person's own words, and a lookalike uploads note in it
  // could name any file on this host, which a remote run would then ship.
  // Only a file in this session's own uploads folder counts.
  const exists =
    opts.exists ??
    ((path: string) =>
      opts.sessionId
        ? isSessionUploadFile(opts.sessionId, path)
        : Promise.resolve(false));
  const maxImages = Math.max(0, opts.maxImages ?? Infinity);
  const blocks: string[] = [];
  const attachments: StagedAttachment[] = [];
  const images: ImageInput[] = [];
  let missing = 0;
  let droppedImages = 0;
  for (const entry of entries) {
    const text = entry.content.trim();
    const files = entryAttachments(entry);
    const inline = entryInlineImages(entry);
    if (!text && !files.length && !inline.length) continue;
    const lines: string[] = [];
    for (const file of files) {
      if (await exists(file.path)) {
        const where = await opts.locate?.(file);
        if (!where) {
          attachments.push(file);
          lines.push(`- ${file.name}: ${file.path}`);
        } else if ("path" in where) {
          lines.push(`- ${file.name}: ${where.path}`);
        } else {
          missing++;
          lines.push(`- ${file.name}: not available here (${where.error})`);
        }
      } else {
        missing++;
        lines.push(`- ${file.name}: not available`);
      }
    }
    for (const image of inline) {
      if (images.length < maxImages) images.push(image);
      else droppedImages++;
    }
    blocks.push(
      [
        text,
        inline.length
          ? `(${inline.length} inline image${inline.length === 1 ? "" : "s"})`
          : "",
        lines.length ? `Attached files:\n${lines.join("\n")}` : "",
      ]
        .filter(Boolean)
        .join("\n\n"),
    );
  }
  if (!blocks.length) return { note: "", attachments: [], images: [] };
  let body = blocks.join("\n\n---\n\n");
  if (body.length > MAX_CARRIED_CHARS)
    body = `${body.slice(0, MAX_CARRIED_CHARS)}…`;
  const extras: string[] = [];
  if (images.length)
    extras.push(
      `The ${images.length} inline image(s) from these messages are attached to this turn.`,
    );
  if (droppedImages)
    extras.push(
      `${droppedImages} more inline image(s) did not fit in this turn's image limit.`,
    );
  if (missing && opts.slackThread)
    extras.push(
      "Files from this session's Slack thread can be fetched again with slack_download_file (opensession-slack), which puts them where you work.",
    );
  const note =
    "Earlier messages in this session never reached an agent: the run meant to answer them failed before it started. " +
    "They are the start of this conversation, and the message after this block continues from them.\n\n" +
    `"""\n${body}\n"""` +
    (extras.length ? `\n\n${extras.join("\n")}` : "");
  return { note, attachments, images };
}
