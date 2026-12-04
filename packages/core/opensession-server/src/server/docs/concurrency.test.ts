import { afterEach, describe, expect, test } from "bun:test";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import * as decoding from "lib0/decoding";
import * as encoding from "lib0/encoding";
import * as syncProtocol from "y-protocols/sync";
import * as Y from "yjs";
import { DocsCollab } from "./collab";
import { DocsService } from "./service";
import { COLLAB_SYNC } from "../../shared/docs/types";
import { git } from "../memory-repo/git";

const dirs: string[] = [];
const closers: (() => Promise<void>)[] = [];
afterEach(async () => {
  for (const close of closers.splice(0)) await close();
  for (const dir of dirs.splice(0))
    await rm(dir, { recursive: true, force: true });
});

function start(base: string) {
  const service = new DocsService({ base });
  const clients = new Map<string, Peer>();
  const collab = new DocsCollab(
    service,
    { send: (id, data) => clients.get(id)?.receive(data), close: () => {} },
    join(base, "ystate"),
  );
  let closed = false;
  const stop = async () => {
    if (closed) return;
    closed = true;
    await collab.shutdown();
    await service.close();
  };
  closers.push(stop);
  return { service, collab, clients, stop };
}

/** An editor whose frames to the server can be held, like a slow network. */
class Peer {
  doc = new Y.Doc();
  outbox: Uint8Array[] = [];
  held = false;
  constructor(
    readonly id: string,
    readonly collab: DocsCollab,
  ) {
    this.doc.on("update", (update: Uint8Array, origin: unknown) => {
      if (origin === this) return;
      const encoder = encoding.createEncoder();
      encoding.writeVarUint(encoder, COLLAB_SYNC);
      syncProtocol.writeUpdate(encoder, update);
      this.send(encoding.toUint8Array(encoder));
    });
  }
  send(frame: Uint8Array) {
    if (this.held) this.outbox.push(frame);
    else this.collab.message(this.id, frame);
  }
  release() {
    this.held = false;
    for (const frame of this.outbox.splice(0))
      this.collab.message(this.id, frame);
  }
  receive(data: Uint8Array) {
    const decoder = decoding.createDecoder(data);
    if (decoding.readVarUint(decoder) !== COLLAB_SYNC) return;
    const encoder = encoding.createEncoder();
    encoding.writeVarUint(encoder, COLLAB_SYNC);
    syncProtocol.readSyncMessage(decoder, encoder, this.doc, this);
    if (encoding.length(encoder) > 1) this.send(encoding.toUint8Array(encoder));
  }
  hello() {
    const encoder = encoding.createEncoder();
    encoding.writeVarUint(encoder, COLLAB_SYNC);
    syncProtocol.writeSyncStep1(encoder, this.doc);
    this.send(encoding.toUint8Array(encoder));
  }
  /** Type into the text of top-level block `block`. */
  type(block: number, at: number, text: string) {
    const el = this.doc.getXmlFragment("default").get(block) as Y.XmlElement;
    (el.get(0) as Y.XmlText).insert(at, text);
  }
}

async function page(markdown: string) {
  const base = await mkdtemp(join(tmpdir(), "docs-accept-"));
  dirs.push(base);
  const live = start(base);
  await live.service.createPage("team", { title: "Live", markdown });
  return { base, ...live };
}

async function join2(live: Awaited<ReturnType<typeof page>>) {
  const a = new Peer("a", live.collab);
  const b = new Peer("b", live.collab);
  live.clients.set("a", a);
  live.clients.set("b", b);
  await live.collab.open("a", "team", "Live.md", { name: "Ada" });
  a.hello();
  await live.collab.open("b", "team", "Live.md", { name: "Bo" });
  b.hello();
  return { a, b };
}

const tick = (ms: number) => new Promise((r) => setTimeout(r, ms));

const file = (base: string, path = "Live.md") =>
  readFile(join(base, "work", "team", path), "utf8");
const bare = (base: string) => ["--git-dir", join(base, "repos", "team.git")];

describe("two people on one page", () => {
  test("typing into the same line at once keeps both", async () => {
    const live = await page("# Live\n\nHello\n");
    const { a, b } = await join2(live);
    // Both type before either sees the other's keystrokes.
    a.held = true;
    b.held = true;
    a.type(1, 5, " from Ada");
    b.type(1, 5, " from Bo");
    a.release();
    // A save lands between the two people's frames.
    await live.collab.flush("team", []);
    b.release();
    await live.collab.flush("team", []);
    const text = await file(live.base);
    expect(text).toContain("from Ada");
    expect(text).toContain("from Bo");
    expect(a.doc.getXmlFragment("default").toString()).toBe(
      b.doc.getXmlFragment("default").toString(),
    );
  }, 30_000);

  test("edits made while offline merge on reconnect", async () => {
    const live = await page("# Live\n\nOne\n\nTwo\n");
    const { a, b } = await join2(live);
    live.collab.close("b");
    b.held = true;
    b.type(2, 3, " offline");
    a.type(1, 3, " online");
    await live.collab.flush("team", []);
    // Bo comes back with the same document and syncs both ways.
    b.outbox = [];
    b.held = false;
    await live.collab.open("b", "team", "Live.md", { name: "Bo" });
    b.hello();
    await live.collab.flush("team", []);
    const text = await file(live.base);
    expect(text).toBe("# Live\n\nOne online\n\nTwo offline\n");
  }, 30_000);

  test("an agent's write keeps what someone typed after the agent read", async () => {
    const live = await page("# Live\n\nIntro\n");
    const { a } = await join2(live);
    a.type(1, 5, " typed by Ada");
    // The agent reads right away, before the debounced save.
    const read = await live.service.read("team", "Live.md");
    a.type(1, 18, " and more");
    await live.service.writePage(
      "team",
      "Live.md",
      `${read.markdown}\nAdded by an agent\n`,
    );
    await live.collab.flush("team", []);
    const text = await file(live.base);
    expect(text).toContain("Added by an agent");
    expect(text).toContain("typed by Ada and more");
  }, 30_000);

  test("an agent's write merges with what was saved since the agent read", async () => {
    const live = await page("# Live\n\nIntro\n\nBody\n");
    const { a } = await join2(live);
    const read = await live.service.read("team", "Live.md");
    // Ada keeps typing and her edit is saved before the agent writes.
    a.type(1, 5, " by Ada");
    await live.collab.flush("team", []);
    await live.service.writePage(
      "team",
      "Live.md",
      read.markdown.replace("Body", "Body by an agent"),
      { name: "Agent" },
      undefined,
      read.markdown,
    );
    await live.collab.flush("team", []);
    expect(await file(live.base)).toBe(
      "# Live\n\nIntro by Ada\n\nBody by an agent\n",
    );
    expect(a.doc.getXmlFragment("default").toString()).toContain("by an agent");
  }, 30_000);

  test("an agent's write to lines someone changed since its read fails", async () => {
    const live = await page("# Live\n\nIntro\n");
    const { a } = await join2(live);
    const read = await live.service.read("team", "Live.md");
    a.type(1, 5, " by Ada");
    await live.collab.flush("team", []);
    await expect(
      live.service.writePage(
        "team",
        "Live.md",
        read.markdown.replace("Intro", "Intro by an agent"),
        { name: "Agent" },
        undefined,
        read.markdown,
      ),
    ).rejects.toThrow("changed where you edited it");
    expect(await file(live.base)).toBe("# Live\n\nIntro by Ada\n");
  }, 30_000);
});

describe("a Team page and a failed push", () => {
  test("an edit saved while the push fails reaches the shared repository after a restart", async () => {
    const live = await page("# Live\n\nHello\n");
    const { a } = await join2(live);
    const lock = join(
      live.base,
      "repos",
      "team.git",
      "refs",
      "heads",
      "main.lock",
    );
    await writeFile(lock, "");
    a.type(1, 5, " world");
    await live.collab.flush("team", []);
    live.collab.close("a");
    // The commit lands locally; only its push fails.
    await live.service.flushCommits("team").catch(() => {});
    expect(await file(live.base)).toBe("# Live\n\nHello world\n");
    const local = await git(["log", "-1", "--format=%s"], {
      cwd: join(live.base, "work", "team"),
    });
    expect(local.stdout).toContain("Edit Live");
    // The process restarts while the shared repository is still locked.
    await live.stop();
    await rm(lock);
    const again = start(live.base);
    // Opening the page is enough to push what was left behind.
    const reread = await again.service.read("team", "Live.md");
    expect(reread.markdown).toBe("# Live\n\nHello world\n");
    await again.service.syncFromBare("team");
    const shown = await git([...bare(live.base), "show", "main:Live.md"]);
    expect(shown.stdout).toBe("# Live\n\nHello world\n");
  }, 30_000);

  test("an edit saved while the process stops mid-push is committed and pushed on start", async () => {
    const live = await page("# Live\n\nHello\n");
    const lock = join(
      live.base,
      "repos",
      "team.git",
      "refs",
      "heads",
      "main.lock",
    );
    await writeFile(lock, "");
    // Written to the checkout, then the process dies before the commit.
    await writeFile(
      join(live.base, "work", "team", "Live.md"),
      "# Live\n\nKept\n",
    );
    await live.stop();
    await rm(lock);
    const again = start(live.base);
    await again.service.tree("team");
    await again.service.syncFromBare("team");
    const shown = await git([...bare(live.base), "show", "main:Live.md"]);
    expect(shown.stdout).toBe("# Live\n\nKept\n");
  }, 30_000);

  test("someone else's push to the shared repository merges with a live edit", async () => {
    const live = await page("# Live\n\nOne\n\nTwo\n");
    const { a } = await join2(live);
    // A session clones the space and pushes a change to the second line.
    const clone = join(live.base, "clone");
    await git(["clone", "-q", join(live.base, "repos", "team.git"), clone]);
    await writeFile(
      join(clone, "Live.md"),
      "# Live\n\nOne\n\nTwo from a session\n",
    );
    await git(["commit", "-qam", "Session edit"], {
      cwd: clone,
      env: {
        GIT_AUTHOR_NAME: "S",
        GIT_AUTHOR_EMAIL: "s@example.test",
        GIT_COMMITTER_NAME: "S",
        GIT_COMMITTER_EMAIL: "s@example.test",
      },
    });
    await git(["push", "-q", "origin", "main"], { cwd: clone });
    // Meanwhile Ada edits the first line.
    a.type(1, 3, " from Ada");
    await live.collab.flush("team", []);
    live.collab.close("a");
    await live.service.flushCommits("team");
    await live.service.syncFromBare("team");
    const shown = await git([...bare(live.base), "show", "main:Live.md"]);
    expect(shown.stdout).toBe("# Live\n\nOne from Ada\n\nTwo from a session\n");
  }, 30_000);

  test("a push that merges someone else's change reaches a page still open", async () => {
    const live = await page("# Live\n\nOne\n\nTwo\n");
    const { a } = await join2(live);
    const clone = join(live.base, "clone");
    await git(["clone", "-q", join(live.base, "repos", "team.git"), clone]);
    await writeFile(
      join(clone, "Live.md"),
      "# Live\n\nOne\n\nTwo from a session\n",
    );
    await git(["commit", "-qam", "Session edit"], {
      cwd: clone,
      env: {
        GIT_AUTHOR_NAME: "S",
        GIT_AUTHOR_EMAIL: "s@example.test",
        GIT_COMMITTER_NAME: "S",
        GIT_COMMITTER_EMAIL: "s@example.test",
      },
    });
    await git(["push", "-q", "origin", "main"], { cwd: clone });
    // Ada stays on the page; her batch commit's push is rejected and merges.
    a.type(1, 3, " from Ada");
    await live.collab.flush("team", []);
    await live.service.flushCommits("team");
    await tick(50);
    expect(a.doc.getXmlFragment("default").toString()).toContain(
      "Two from a session",
    );
    // Her next edit keeps the session's change.
    a.type(1, 12, "!");
    await live.collab.flush("team", []);
    expect(await file(live.base)).toBe(
      "# Live\n\nOne from Ada!\n\nTwo from a session\n",
    );
  }, 30_000);

  test("an agent's write made over a session's change not taken yet keeps the next edit whole", async () => {
    const live = await page("# Live\n\nOne\n\nApril\n");
    const { a } = await join2(live);
    const clone = join(live.base, "clone");
    await git(["clone", "-q", join(live.base, "repos", "team.git"), clone]);
    await writeFile(join(clone, "Live.md"), "# Live\n\nOne\n\nMay\n");
    await git(["commit", "-qam", "Session edit"], {
      cwd: clone,
      env: {
        GIT_AUTHOR_NAME: "S",
        GIT_AUTHOR_EMAIL: "s@example.test",
        GIT_COMMITTER_NAME: "S",
        GIT_COMMITTER_EMAIL: "s@example.test",
      },
    });
    await git(["push", "-q", "origin", "main"], { cwd: clone });
    // The agent edits the first line of the page as it read it, before
    // Docs has taken the session's change to the last one.
    const read = "# Live\n\nOne\n\nApril\n";
    // What reaches the open page, in order.
    const reached: string[] = [];
    const onExternalWrite = live.service.hooks.onExternalWrite!;
    live.service.hooks.onExternalWrite = (space, path, markdown, before) => {
      reached.push(markdown);
      onExternalWrite(space, path, markdown, before);
    };
    await live.service.writePage(
      "team",
      "Live.md",
      "# Live\n\nOne edited\n\nApril\n",
      undefined,
      undefined,
      read,
    );
    // The session's change is taken first, and the agent's write is made
    // on top of it. The page hears of both in that order, so its copy of
    // the file ends as the file on disk; its next save would otherwise
    // merge against a file without one of them.
    expect(reached).toEqual([
      "# Live\n\nOne\n\nMay\n",
      "# Live\n\nOne edited\n\nMay\n",
    ]);
    await tick(50);
    // Ada, still on the page, changes the session's May to June.
    const last = a.doc.getXmlFragment("default").get(2) as Y.XmlElement;
    const words = last.get(0) as Y.XmlText;
    expect(words.toString()).toBe("May");
    words.delete(0, 3);
    words.insert(0, "June");
    await live.collab.flush("team", []);
    expect(await file(live.base)).toBe("# Live\n\nOne edited\n\nJune\n");
  }, 30_000);

  test("a save merges a file changed under the room it has not heard about", async () => {
    const live = await page("# Live\n\nOne\n\nTwo\n");
    const { a } = await join2(live);
    // The file changes on disk without the room being told yet.
    await writeFile(
      join(live.base, "work", "team", "Live.md"),
      "# Live\n\nOne\n\nTwo changed\n",
    );
    a.type(1, 3, " typed");
    await live.collab.flush("team", []);
    expect(await file(live.base)).toBe("# Live\n\nOne typed\n\nTwo changed\n");
    expect(a.doc.getXmlFragment("default").toString()).toContain("Two changed");
  }, 30_000);
});
