import { describe, expect, test } from "bun:test";
import {
  mkdtemp,
  readFile,
  readdir,
  rm,
  writeFile,
  mkdir,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { guestRemoteArg, guestScript } from "./sandbox/adapters/tart";
import {
  copyIntoSandbox,
  placeFilesForSession,
  recoveredFileLocator,
  sandboxWriteChars,
} from "./session-file-placement";

/** macOS's argument budget, less room for the environment beside it. */
const MAC_ARG_BUDGET = 256 * 1024 - 32 * 1024;

/** The single shell argument Tart's driver sends for one writeFile: the
 *  content base64-encoded into a script, the script base64-encoded again. */
function tartWriteArg(path: string, content: string): string {
  const encoded = Buffer.from(content, "utf-8").toString("base64");
  return guestRemoteArg(
    guestScript(
      `mkdir -p '${dirname(path)}' && printf %s ${encoded} | base64 -d > '${path}'`,
    ),
  );
}

/** A Sandbox stand-in whose "machine" is a local directory: writeFile and a
 *  real `sh` run there, so the transfer script itself is exercised. */
function localSandbox(opts: { tart?: boolean } = {}) {
  const largestArg = { bytes: 0 };
  return {
    largestArg,
    async writeFile(path: string, content: string) {
      if (opts.tart) {
        // Tart's own guard, then the argument its transport really sends.
        if (Buffer.byteLength(content) > 512 * 1024)
          throw new Error("exceeds the command channel limit");
        const arg = Buffer.byteLength(tartWriteArg(path, content));
        largestArg.bytes = Math.max(largestArg.bytes, arg);
        if (arg > MAC_ARG_BUDGET) throw new Error("argument list too long");
      }
      await mkdir(dirname(path), { recursive: true });
      await writeFile(path, content);
    },
    async exec(cmd: string[]) {
      const proc = Bun.spawn(cmd, { stdout: "pipe", stderr: "pipe" });
      const [stdout, stderr, exitCode] = await Promise.all([
        new Response(proc.stdout).text(),
        new Response(proc.stderr).text(),
        proc.exited,
      ]);
      return { exitCode, stdout, stderr };
    },
  };
}

describe("copyIntoSandbox", () => {
  test("moves a recording into a Tart Mac within its command argument budget", async () => {
    const dir = await mkdtemp(join(tmpdir(), "placement-"));
    try {
      const source = join(dir, "clip.mov");
      // A screen-recording-sized file, every byte value present.
      const bytes = Buffer.alloc(30 * 1024 * 1024);
      for (let i = 0; i < bytes.length; i++) bytes[i] = i % 256;
      await writeFile(source, bytes);
      const target = join(dir, "sandbox", "slack-F1", "clip.mov");
      const sandbox = localSandbox({ tart: true });
      await copyIntoSandbox(sandbox, source, target, sandboxWriteChars("tart"));
      expect((await readFile(target)).equals(bytes)).toBe(true);
      expect(await readdir(dirname(target))).toEqual(["clip.mov"]);
      expect(sandbox.largestArg.bytes).toBeGreaterThan(0);
      expect(sandbox.largestArg.bytes).toBeLessThanOrEqual(MAC_ARG_BUDGET);
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });

  test("the other providers' part size would not fit Tart's transport", async () => {
    const dir = await mkdtemp(join(tmpdir(), "placement-"));
    try {
      const source = join(dir, "clip.mov");
      await writeFile(source, Buffer.alloc(2 * 1024 * 1024, 7));
      await expect(
        copyIntoSandbox(
          localSandbox({ tart: true }),
          source,
          join(dir, "sandbox", "clip.mov"),
          sandboxWriteChars("daytona"),
        ),
      ).rejects.toThrow();
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });
});

describe("placeFilesForSession", () => {
  const file = {
    name: "clip.mov",
    path: "/uploads/bks-1/slack/slack-F1/clip.mov",
  };

  test("a session on this machine reads the host path", async () => {
    expect(
      await placeFilesForSession("bks-1", [file], { session: { id: "bks-1" } }),
    ).toEqual([{ path: file.path }]);
  });

  test("a Runner session gets a clear no, never a host path", async () => {
    const [placed] = await placeFilesForSession("bks-1", [file], {
      session: { id: "bks-1", runner: { id: "r1" } } as any,
    });
    expect(placed).toEqual({
      error:
        "this session works on a Runner, which downloads cannot be copied to yet",
    });
  });

  test("a Sandbox session gets a copy in its scratch dir", async () => {
    const writes: string[] = [];
    const [placed] = await placeFilesForSession(
      "bks-1",
      [{ ...file, path: join(import.meta.dir, "session-file-placement.ts") }],
      {
        session: {
          id: "bks-1",
          sandbox: { provider: "daytona", workspace: "volume" },
        } as any,
        sandbox: async () => ({
          async writeFile(path: string) {
            writes.push(path);
          },
          async exec() {
            return { exitCode: 0, stdout: "", stderr: "" };
          },
        }),
      },
    );
    expect(placed).toEqual({
      path: "/home/ubuntu/.opensession/session-scratch/bks-1/slack/server/session-file-placement.ts",
    });
    expect(writes[0]).toEndWith("session-file-placement.ts.part-0");
  });

  test("an unreachable Sandbox is reported per file", async () => {
    const [placed] = await placeFilesForSession("bks-1", [file], {
      session: {
        id: "bks-1",
        sandbox: { provider: "daytona", workspace: "volume" },
      } as any,
      sandbox: async () => null,
    });
    expect(placed).toEqual({
      error: "this session's Sandbox is not reachable",
    });
  });
});

describe("recoveredFileLocator", () => {
  const big = {
    name: "recording.mov",
    path: join(import.meta.dir, "session-file-placement.ts"),
  };
  const small = {
    name: "notes.txt",
    path: join(import.meta.dir, "session-file-placement.test.ts"),
  };
  const sandboxed = (sandboxId?: string) =>
    ({
      id: "bks-1",
      sandbox: { provider: "daytona", workspace: "volume", sandboxId },
    }) as any;

  test("a session on this machine reads host paths, no locator", async () => {
    expect(await recoveredFileLocator({ id: "bks-1" }, [])).toBeUndefined();
  });

  test("what fits the payload budget rides the turn", async () => {
    const locate = await recoveredFileLocator(sandboxed("sb-1"), [], {
      budget: 1024 * 1024,
    });
    expect(await locate!(small)).toBeUndefined();
  });

  test("a larger file is copied into a Sandbox that already exists", async () => {
    const placed: string[] = [];
    const locate = await recoveredFileLocator(sandboxed("sb-1"), [], {
      budget: 10,
      place: async (_id, files, opts) => {
        placed.push(`${opts?.folder}:${files[0]!.name}`);
        return [{ path: "/sandbox/scratch/recovered/recording.mov" }];
      },
    });
    expect(await locate!(big)).toEqual({
      path: "/sandbox/scratch/recovered/recording.mov",
    });
    expect(placed).toEqual(["recovered:recording.mov"]);
  });

  test("a Sandbox not provisioned yet gets a reason, not a copy attempt", async () => {
    let tried = false;
    const locate = await recoveredFileLocator(sandboxed(undefined), [], {
      budget: 10,
      place: async () => {
        tried = true;
        return [];
      },
    });
    expect(await locate!(big)).toEqual({
      error:
        "too large to send with this turn, and the Sandbox did not exist yet to copy it into",
    });
    expect(tried).toBe(false);
  });

  test("the turn's own attachments use the budget first", async () => {
    const locate = await recoveredFileLocator(sandboxed("sb-1"), [big], {
      budget: 1,
      place: async () => [{ error: "this session works on a Runner" }],
    });
    expect(await locate!(small)).toEqual({
      error: "this session works on a Runner",
    });
  });
});
