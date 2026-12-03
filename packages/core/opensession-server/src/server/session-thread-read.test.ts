import { afterEach, describe, expect, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { prepareEntriesForWire } from "./jsonl-parser";
import { sessionThread } from "./session-thread";
import { latestThreadFromStore } from "./session-thread-read";
import { TranscriptStore } from "./transcript-store";
import type { TranscriptEntry } from "./types";

const cleanups: Array<() => void> = [];
afterEach(() => {
  while (cleanups.length) cleanups.pop()!();
});

function setup() {
  const dir = mkdtempSync(join(tmpdir(), "session-thread-read-"));
  const store = new TranscriptStore(join(dir, "transcripts.db"));
  cleanups.push(() => {
    store.close();
    rmSync(dir, { recursive: true, force: true });
  });
  // The actor RPC surface the route reads through, over the local store.
  const rpc = {
    needsImport: async (id: string) => store.needsImport(id),
    getImportInfo: async (id: string) => store.getImportInfo(id),
    readTranscriptIndex: async (id: string) => store.readTranscriptIndex(id),
    readRange: async (
      id: string,
      from: number,
      to: number,
      after?: number,
      limit?: number,
    ) => store.readRange(id, from, to, after, limit),
  };
  return { store, rpc };
}

let n = 0;
function entry(
  type: TranscriptEntry["type"],
  content = "",
  patch: Partial<TranscriptEntry> = {},
): TranscriptEntry {
  n += 1;
  return {
    id: `e${n}`,
    type,
    content,
    timestamp: `2026-12-02T08:${String(n).padStart(2, "0")}:00Z`,
    ...patch,
  };
}

const conversation = [
  entry("user", "Fix the flaky upload test"),
  entry("assistant", "Looking at it"),
  entry("tool_use", "", { toolName: "Bash", toolInput: { command: "ls" } }),
  entry("tool_result", "a.ts"),
  entry("assistant", "Fixed it."),
  entry("user", "Now the retry"),
  entry("assistant", "Done."),
  entry("user", "Open a PR"),
  entry("assistant", "Pushing the branch"),
  entry("tool_use", "", {
    toolName: "Bash",
    toolInput: { command: "git push" },
  }),
  entry("tool_result", "ok"),
  entry("assistant", "PR #12 is open."),
];

describe("latestThreadFromStore", () => {
  test("reads the same thread as the full transcript", async () => {
    const { store, rpc } = setup();
    await store.importLegacyTranscript("s1", conversation, "live-only", null);
    const fast = await latestThreadFromStore(
      { id: "s1", transcriptPath: null },
      rpc,
    );
    const full = sessionThread(prepareEntriesForWire(conversation));
    expect(fast).not.toBeNull();
    expect(fast!.first?.content).toBe(full.first?.content);
    expect(fast!.hidden).toBe(full.hidden);
    expect(fast!.entries.map((e) => e.content)).toEqual(
      full.entries.map((e) => e.content),
    );
  });

  test("a session the store has not imported reads the full transcript", async () => {
    const { rpc } = setup();
    expect(
      await latestThreadFromStore({ id: "missing", transcriptPath: null }, rpc),
    ).toBeNull();
  });
});
