/**
 * Put files a server-side tool fetched (Slack downloads) where the session's
 * agent can open them. A session whose checkout is on this machine reads the
 * Open Session host's paths directly. A Sandbox session gets a copy in its
 * own scratch dir, written through the provider's file API. A Runner
 * workspace has no file channel from here, so it gets a clear "cannot",
 * never a host path it would fail to open.
 */

import { open, stat } from "node:fs/promises";
import { basename, dirname } from "node:path";
import {
  MAX_SHIPPED_ATTACHMENT_BYTES,
  sanitizeAttachmentName,
  type StagedAttachment,
} from "./prompt-attachments";
import type { Sandbox } from "./sandbox";
import { hasRemoteWorkspace } from "./sandbox/workspace-exec";
import { findSession } from "./session-cache";
import { activeSandboxFor } from "./session-sandbox";
import { sandboxSessionScratchDir } from "./session-scratch";

export type Placement = { path: string } | { error: string };

/**
 * Base64 text per provider write. Tart sends a write as one shell argument to
 * the macOS guest: its driver base64-encodes the content into a script, and
 * guestRemoteArg base64-encodes that script again, so C characters become
 * about 16C/9 in an argument that must fit macOS's 256 KiB budget with the
 * environment beside it. 96 KiB parts make arguments of about 171 KiB. Other
 * providers stream writes through their own API and take larger parts.
 */
export const TART_WRITE_CHARS = 96 * 1024;
export const SANDBOX_WRITE_CHARS = 1024 * 1024;

export function sandboxWriteChars(provider?: string): number {
  return provider === "tart" ? TART_WRITE_CHARS : SANDBOX_WRITE_CHARS;
}

/**
 * Largest file copied into a Sandbox. Composer uploads may be many GiB; a copy
 * moves through the provider's write API part by part, so a bigger file is
 * reported as unavailable rather than tying up the server and the guest disk
 * (the parts and the joined base64 sit beside the result until it decodes).
 */
export const MAX_SANDBOX_COPY_BYTES = 512 * 1024 * 1024;

/**
 * Copy one host file into a Sandbox at `target`. The provider writes text, so
 * the bytes travel as base64 parts, are joined and decoded there, and the
 * result's size is checked before the path is reported. The file is read one
 * part at a time, so memory stays bounded by the part size.
 */
export async function copyIntoSandbox(
  sandbox: Pick<Sandbox, "exec" | "writeFile">,
  hostPath: string,
  target: string,
  partChars = SANDBOX_WRITE_CHARS,
  maxBytes = MAX_SANDBOX_COPY_BYTES,
): Promise<void> {
  if (!sandbox.writeFile) throw new Error("this Sandbox has no file transfer");
  const handle = await open(hostPath, "r");
  const parts: string[] = [];
  let size = 0;
  try {
    size = (await handle.stat()).size;
    if (size > maxBytes)
      throw new Error(
        `too large to copy into the Sandbox (over ${Math.floor(maxBytes / (1024 * 1024))} MiB)`,
      );
    // Whole base64 groups per part, so the joined parts decode as one stream.
    const chunk = Buffer.alloc(Math.max(3, Math.floor(partChars / 4) * 3));
    for (let at = 0, i = 0; at < size || i === 0; i++) {
      let filled = 0;
      while (filled < chunk.length && at + filled < size) {
        const { bytesRead } = await handle.read(
          chunk,
          filled,
          chunk.length - filled,
          at + filled,
        );
        if (bytesRead === 0) break;
        filled += bytesRead;
      }
      at += filled;
      const part = `${target}.part-${i}`;
      await sandbox.writeFile(
        part,
        chunk.subarray(0, filled).toString("base64"),
      );
      parts.push(part);
      if (filled === 0) break;
    }
  } finally {
    await handle.close();
  }
  // macOS guests' base64 decodes with -D, Linux with -d.
  const script =
    'set -e; out="$1"; size="$2"; shift 2; cat "$@" > "$out.b64"; ' +
    '(base64 -d < "$out.b64" 2>/dev/null || base64 -D < "$out.b64") > "$out"; ' +
    'rm -f "$@" "$out.b64"; test "$(wc -c < "$out" | tr -d " ")" = "$size"';
  const result = await sandbox.exec([
    "sh",
    "-c",
    script,
    "sh",
    target,
    String(size),
    ...parts,
  ]);
  if (result.exitCode !== 0)
    throw new Error(
      `copy into the Sandbox failed${result.stderr ? `: ${result.stderr.trim().slice(0, 200)}` : ""}`,
    );
}

export async function placeFilesForSession(
  sessionId: string,
  files: Array<{ name: string; path: string }>,
  deps: {
    /** Scratch subfolder the copies go in (default "slack"). */
    folder?: string;
    session?: Parameters<typeof hasRemoteWorkspace>[0] & {
      id: string;
      sandbox?: { provider?: string };
    };
    sandbox?: () => Promise<Pick<Sandbox, "exec" | "writeFile"> | null>;
  } = {},
): Promise<Placement[]> {
  const session = deps.session ?? findSession(sessionId);
  if (!session || !hasRemoteWorkspace(session))
    return files.map((file) => ({ path: file.path }));
  if (session.runner)
    return files.map(() => ({
      error:
        "this session works on a Runner, which downloads cannot be copied to yet",
    }));
  let sandbox: Pick<Sandbox, "exec" | "writeFile"> | null = null;
  try {
    sandbox = deps.sandbox
      ? await deps.sandbox()
      : await activeSandboxFor(findSession(sessionId)!, { wake: true });
  } catch (error) {
    console.warn(`[slack-download] ${sessionId}: Sandbox unavailable:`, error);
  }
  if (!sandbox)
    return files.map(() => ({
      error: "this session's Sandbox is not reachable",
    }));
  const root = `${sandboxSessionScratchDir(session.id, session.sandbox?.provider)}/${deps.folder ?? "slack"}`;
  const placed: Placement[] = [];
  for (const file of files) {
    // Keep the host layout's per-file folder (slack-<file id>), so two files
    // with one name stay apart.
    const target = `${root}/${sanitizeAttachmentName(basename(dirname(file.path)))}/${sanitizeAttachmentName(basename(file.path))}`;
    try {
      await copyIntoSandbox(
        sandbox,
        file.path,
        target,
        sandboxWriteChars(session.sandbox?.provider),
      );
      placed.push({ path: target });
    } catch (error) {
      placed.push({
        error: error instanceof Error ? error.message : String(error),
      });
    }
  }
  return placed;
}

type LocatorSession = Parameters<typeof hasRemoteWorkspace>[0] & {
  id: string;
  sandbox?: { provider?: string; sandboxId?: string; workspace?: string };
};

async function sizeOf(path: string): Promise<number> {
  return stat(path).then(
    (info) => info.size,
    () => 0,
  );
}

/** A host file to copy into the Sandbox once this turn's launch has it. */
export type DeferredCopy = { hostPath: string; target: string };

/**
 * Where a recovered attachment can be opened by a turn that runs off this
 * machine (recoverUnansweredPrompts' `locate`), or undefined for a session on
 * this machine. Files that fit the remote payload budget, after the turn's own
 * attachments, ride the turn as usual. A larger one (a screen recording) is
 * given a path in the Sandbox's scratch dir and queued in `deferred`: the
 * Sandbox launch copies it there once the machine is ready, before the agent
 * starts, whether the Sandbox already existed or this launch provisions it. A
 * Runner has no file channel, so it gets a reason instead of a path.
 */
export async function recoveredFileLocator(
  session: LocatorSession,
  turnAttachments: StagedAttachment[],
  deps: { budget?: number; maxCopyBytes?: number } = {},
): Promise<
  | {
      locate: (file: StagedAttachment) => Promise<Placement | undefined>;
      deferred: DeferredCopy[];
    }
  | undefined
> {
  if (!hasRemoteWorkspace(session)) return undefined;
  const budget = deps.budget ?? MAX_SHIPPED_ATTACHMENT_BYTES;
  const maxCopy = deps.maxCopyBytes ?? MAX_SANDBOX_COPY_BYTES;
  let shipped = 0;
  for (const own of turnAttachments) shipped += await sizeOf(own.path);
  const deferred: DeferredCopy[] = [];
  const root = `${sandboxSessionScratchDir(session.id, session.sandbox?.provider)}/recovered`;
  return {
    deferred,
    locate: async (file) => {
      const size = await sizeOf(file.path);
      if (shipped + size <= budget) {
        shipped += size;
        return undefined;
      }
      if (session.runner)
        return {
          error:
            "too large to send with this turn, and a Runner workspace has no way to receive it",
        };
      if (size > maxCopy)
        return {
          error: `too large to copy into the Sandbox (over ${Math.floor(maxCopy / (1024 * 1024))} MiB)`,
        };
      const target = `${root}/${sanitizeAttachmentName(basename(file.path))}`;
      deferred.push({ hostPath: file.path, target });
      return { path: target };
    },
  };
}

/** Run the queued copies into the Sandbox a launch just made ready. A copy
 *  that fails is logged and named back, so the caller can say so. */
export async function runDeferredCopies(
  sandbox: Pick<Sandbox, "exec" | "writeFile">,
  copies: DeferredCopy[],
  provider?: string,
): Promise<string[]> {
  const failed: string[] = [];
  for (const copy of copies) {
    try {
      await copyIntoSandbox(
        sandbox,
        copy.hostPath,
        copy.target,
        sandboxWriteChars(provider),
      );
    } catch (error) {
      console.warn(
        `[recovered-files] could not copy ${copy.hostPath} into the Sandbox:`,
        error,
      );
      failed.push(copy.target);
    }
  }
  return failed;
}
