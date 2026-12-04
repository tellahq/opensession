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
import {
  copyIntoSandbox,
  placeFilesForSession,
} from "./session-file-placement";

/** A Sandbox stand-in whose "machine" is a local directory: writeFile and a
 *  real `sh` run there, so the transfer script itself is exercised. */
function localSandbox() {
  return {
    async writeFile(path: string, content: string) {
      // Tart's limit, the smallest any provider has.
      if (Buffer.byteLength(content) > 512 * 1024)
        throw new Error("exceeds the command channel limit");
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
  test("moves a recording across in provider-safe parts, leaving only the file", async () => {
    const dir = await mkdtemp(join(tmpdir(), "placement-"));
    try {
      const source = join(dir, "clip.mov");
      // A screen-recording-sized file, every byte value present: about 160
      // parts, each within Tart's write limit.
      const bytes = Buffer.alloc(30 * 1024 * 1024);
      for (let i = 0; i < bytes.length; i++) bytes[i] = i % 256;
      await writeFile(source, bytes);
      const target = join(dir, "sandbox", "slack-F1", "clip.mov");
      await copyIntoSandbox(localSandbox(), source, target);
      expect((await readFile(target)).equals(bytes)).toBe(true);
      expect(await readdir(dirname(target))).toEqual(["clip.mov"]);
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
