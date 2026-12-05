import { afterEach, describe, expect, test } from "bun:test";
import {
  lstat,
  mkdir,
  mkdtemp,
  readFile,
  rename,
  rm,
  symlink,
  writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import * as decoding from "lib0/decoding";
import * as encoding from "lib0/encoding";
import * as syncProtocol from "y-protocols/sync";
import * as Y from "yjs";
import { z } from "zod";
import { DocsCollab } from "./collab";
import { DocsService } from "./service";
import { applyDocToYDoc, loadMarkdown } from "./model";
import {
  isEditablePagePath,
  normalizeDocPath,
  resolveLink,
} from "../../shared/docs/paths";
import { COLLAB_CONTROL, COLLAB_SYNC } from "../../shared/docs/types";
import { git } from "../memory-repo/git";

const dirs: string[] = [];
const closers: (() => Promise<void>)[] = [];
afterEach(async () => {
  for (const close of closers.splice(0)) await close();
  for (const dir of dirs.splice(0))
    await rm(dir, { recursive: true, force: true });
});

async function setup() {
  const base = await mkdtemp(join(tmpdir(), "docs-test-"));
  dirs.push(base);
  const service = new DocsService({ base });
  const clients = new Map<string, FakeClient>();
  /** The close code the server gave each connection it closed. */
  const closes = new Map<string, number>();
  const collab = new DocsCollab(
    service,
    {
      send: (id, data) => clients.get(id)?.receive(data),
      close: (id, code) => closes.set(id, code),
    },
    join(base, "ystate"),
  );
  closers.push(async () => {
    await collab.shutdown();
    await service.close();
  });
  return { base, service, collab, clients, closes };
}

class FakeClient {
  doc = new Y.Doc();
  controls: unknown[] = [];
  constructor(
    readonly id: string,
    readonly collab: DocsCollab,
  ) {
    this.doc.on("update", (update: Uint8Array, origin: unknown) => {
      if (origin === this) return;
      const encoder = encoding.createEncoder();
      encoding.writeVarUint(encoder, COLLAB_SYNC);
      syncProtocol.writeUpdate(encoder, update);
      collab.message(id, encoding.toUint8Array(encoder));
    });
  }
  receive(data: Uint8Array) {
    const decoder = decoding.createDecoder(data);
    const type = decoding.readVarUint(decoder);
    if (type === COLLAB_CONTROL) {
      this.controls.push(JSON.parse(decoding.readVarString(decoder)));
      return;
    }
    if (type !== COLLAB_SYNC) return;
    const encoder = encoding.createEncoder();
    encoding.writeVarUint(encoder, COLLAB_SYNC);
    syncProtocol.readSyncMessage(decoder, encoder, this.doc, this);
    if (encoding.length(encoder) > 1)
      this.collab.message(this.id, encoding.toUint8Array(encoder));
  }
  /** What a real provider does on open: ask for the server's state. */
  hello() {
    const encoder = encoding.createEncoder();
    encoding.writeVarUint(encoder, COLLAB_SYNC);
    syncProtocol.writeSyncStep1(encoder, this.doc);
    this.collab.message(this.id, encoding.toUint8Array(encoder));
  }
  text(): string {
    return this.doc.getXmlFragment("default").toString();
  }
}

const tick = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Wait for something that finishes on its own time (a save behind the
 *  space's lock, a room winding down), however slow the machine is. */
async function until(done: () => boolean | Promise<boolean>, ms = 15_000) {
  const end = Date.now() + ms;
  while (!(await done()) && Date.now() < end) await tick(20);
}

describe("docs service", () => {
  test("an editable page is Markdown at a path that stays as it is", () => {
    for (const path of ["Plan.md", "Plans/Q1.MD"])
      expect(isEditablePagePath(path)).toBe(true);
    for (const path of [
      "Plan.txt",
      ".trash/Plan.md",
      ".obsidian/Plan.md",
      ".git/Plan.md",
      "Plans/../Plan.md",
      "../Plan.md",
    ])
      expect(isEditablePagePath(path)).toBe(false);
  });

  test("a flush with nothing new waits for the commit already under way", async () => {
    const { service, base } = await setup();
    await service.createPage("team", { title: "Plan", markdown: "One.\n" });
    await service.savePage("team", () => "Plan.md", "Two.\n", []);
    const first = service.flushCommits("team");
    // Nothing is pending for this one: the first took it and is committing.
    await service.flushCommits("team");
    const log = await git([
      "--git-dir",
      join(base, "repos", "team.git"),
      "log",
      "-1",
      "--format=%s",
      "main",
    ]);
    expect(log.stdout).toContain("Edit Plan");
    await first;
  }, 30_000);

  test("a room's save writes Markdown pages only", async () => {
    const { service, base } = await setup();
    await service.tree("team");
    const ignore = join(base, "work", "team", ".gitignore");
    const before = await readFile(ignore, "utf8");
    await expect(
      service.savePage("team", () => ".gitignore", "# nothing\n", []),
    ).rejects.toThrow("Path is not allowed.");
    expect(await readFile(ignore, "utf8")).toBe(before);
    await expect(
      service.savePage("team", () => "notes.txt", "# nothing\n", []),
    ).rejects.toThrow("Not a page.");
  }, 30_000);

  test("a new team space starts with a welcome page in git", async () => {
    const { service, base } = await setup();
    const tree = await service.tree("team");
    expect(tree.map((e) => e.path)).toEqual(["Welcome.md"]);
    expect(tree[0].icon).toBe("👋");
    const log = await git([
      "--git-dir",
      join(base, "repos", "team.git"),
      "log",
      "--oneline",
    ]);
    expect(log.stdout).toContain("Create space");
  }, 30_000);

  test("edits written before a restart are committed on the next start", async () => {
    const { service, base } = await setup();
    await service.tree("team");
    await writeFile(join(service.workDir("team"), "Welcome.md"), "# Changed\n");
    const next = new DocsService({ base });
    await next.tree("team");
    const log = await git([
      "--git-dir",
      join(base, "repos", "team.git"),
      "log",
      "--oneline",
    ]);
    expect(log.stdout).toContain("Save changes from before a restart");
    await next.close();
  }, 30_000);

  test("subpages, rename with link rewrite, trash and restore", async () => {
    const { service } = await setup();
    const plan = await service.createPage("team", { title: "Plan" });
    const child = await service.createPage("team", {
      parent: plan.path,
      title: "Q1",
    });
    expect(child.path).toBe("Plan/Q1.md");
    await service.createPage("team", {
      title: "Index",
      markdown: "See [the plan](Plan.md), [[Plan]] and [Q1](Plan/Q1.md).\n",
    });
    const renamed = await service.move("team", "Plan.md", "Roadmap.md");
    expect(renamed).toBe("Roadmap.md");
    const index = await service.read("team", "Index.md");
    expect(index.markdown).toBe(
      "See [the plan](Roadmap.md), [[Roadmap]] and [Q1](Roadmap/Q1.md).\n",
    );
    expect((await service.tree("team")).map((e) => e.path)).toContain(
      "Roadmap/Q1.md",
    );
    const backlinks = await service.backlinks("team", "Roadmap.md");
    expect(backlinks.map((b) => b.path)).toEqual(["Index.md"]);
    await service.remove("team", "Roadmap.md");
    expect((await service.tree("team")).map((e) => e.path)).not.toContain(
      "Roadmap/Q1.md",
    );
    expect((await service.trash("team")).map((e) => e.path)).toEqual([
      "Roadmap.md",
    ]);
    await service.restoreFromTrash("team", "Roadmap.md");
    expect((await service.tree("team")).map((e) => e.path)).toContain(
      "Roadmap/Q1.md",
    );
    const history = await service.history("team", "Roadmap.md");
    expect(history.length).toBeGreaterThan(1);
  }, 30_000);

  test("two editors co-edit a page and it is saved as Markdown", async () => {
    const { service, collab, clients, base } = await setup();
    await service.createPage("team", {
      title: "Live",
      markdown: "# Live\n\nHello\n",
    });
    const a = new FakeClient("a", collab);
    const b = new FakeClient("b", collab);
    clients.set("a", a);
    clients.set("b", b);
    await collab.open("a", "team", "Live.md", { name: "Ada" });
    a.hello();
    await collab.open("b", "team", "Live.md", { name: "Bo" });
    b.hello();
    expect(a.text()).toContain("Hello");
    expect(b.text()).toBe(a.text());
    // Ada types into the paragraph.
    const paragraph = a.doc.getXmlFragment("default").get(1) as Y.XmlElement;
    (paragraph.get(0) as Y.XmlText).insert(5, " world");
    await tick(50);
    expect(b.text()).toContain("Hello world");
    await collab.flush("team", []);
    const file = await readFile(join(base, "work", "team", "Live.md"), "utf8");
    expect(file).toBe("# Live\n\nHello world\n");
    expect(a.controls.some((c) => (c as { t: string }).t === "saved")).toBe(
      true,
    );
    // A change written outside the room reaches both editors.
    await service.writePage(
      "team",
      "Live.md",
      "# Live\n\nHello world\n\nFrom an agent\n",
    );
    await tick(50);
    expect(a.text()).toContain("From an agent");
    expect(b.text()).toContain("From an agent");
    collab.close("a");
    collab.close("b");
    await service.flushCommits("team");
    const log = await git(["log", "--format=%an %s"], {
      cwd: join(base, "work", "team"),
    });
    expect(log.stdout).toContain("Ada Edit Live");
  }, 30_000);

  test("unsafe names are refused and a page lands beside, not on, a folder", async () => {
    const { service, base } = await setup();
    for (const path of [
      "...md",
      "a/...md",
      ".git.md",
      ".trash.md",
      "x/.git",
      // Hidden, as anything that starts with a dot is.
      "a/..b.md",
      "x/.keep",
      ".archive/Plan.md",
    ])
      expect(() => normalizeDocPath(path)).toThrow("Path is not allowed.");
    for (const path of ["Notes.md", "a/b..md", "x/keep", "v1.2/Plan.md"])
      expect(normalizeDocPath(path)).toBe(path);
    await expect(service.deleteForever("team", "...md")).rejects.toThrow();
    await expect(service.deleteForever("team", "Gone.md")).rejects.toThrow(
      "Not in trash.",
    );
    expect((await service.tree("team")).map((e) => e.path)).toContain(
      "Welcome.md",
    );
    // Team has a plain folder "Plan/" whose page lives elsewhere.
    await service.createFolder("team", "Plan");
    await service.createPage("team", { folder: "Plan", title: "Q1" });
    const plan = await service.createPage("user-ada", { title: "Plan" });
    await service.createPage("user-ada", { parent: plan.path, title: "Q1" });
    const moved = await service.moveToSpace(
      "user-ada",
      plan.path,
      "team",
      null,
    );
    expect(moved).toBe("Plan 2.md");
    const paths = (await service.tree("team")).map((e) => e.path);
    expect(paths).toContain("Plan/Q1.md");
    expect(paths).toContain("Plan 2/Q1.md");
    expect(
      await readFile(join(base, "work", "team", "Plan", "Q1.md"), "utf8"),
    ).toBe("");
  }, 30_000);

  test("a rename's link rewrite keeps edits an open page has not saved", async () => {
    const { service, collab, clients, base } = await setup();
    await service.createPage("team", { title: "Plan" });
    await service.createPage("team", {
      title: "Index",
      markdown: "See [the plan](Plan.md).\n",
    });
    const a = new FakeClient("a", collab);
    clients.set("a", a);
    await collab.open("a", "team", "Index.md", { name: "Ada" });
    a.hello();
    const paragraph = a.doc.getXmlFragment("default").get(0) as Y.XmlElement;
    (paragraph.get(0) as Y.XmlText).insert(0, "Typed. ");
    // Renamed before the page's save debounce fires.
    await service.move("team", "Plan.md", "Roadmap.md");
    await tick(50);
    await collab.flush("team", []);
    const file = await readFile(join(base, "work", "team", "Index.md"), "utf8");
    expect(file).toBe("Typed. See [the plan](Roadmap.md).\n");
    expect(a.text()).toContain("Typed. ");
  }, 30_000);

  test("a link typed but not saved yet follows a rename", async () => {
    const { service, collab, clients, base } = await setup();
    await service.createPage("team", { title: "Plan" });
    await service.createPage("team", { title: "Index", markdown: "See.\n" });
    const a = new FakeClient("a", collab);
    clients.set("a", a);
    await collab.open("a", "team", "Index.md", { name: "Ada" });
    a.hello();
    applyDocToYDoc(a.doc, loadMarkdown("See [[Plan]].\n"));
    await service.move("team", "Plan.md", "Roadmap.md");
    await tick(50);
    await collab.flush("team", []);
    expect(await readFile(join(base, "work", "team", "Index.md"), "utf8")).toBe(
      "See [[Roadmap]].\n",
    );
  }, 30_000);

  test("a page and a dotted folder never take each other's name", async () => {
    const { service } = await setup();
    await service.createFolder("team", "Release.v2");
    await service.createPage("team", { folder: "Release.v2", title: "Notes" });
    const page = await service.createPage("team", { title: "Release.v2" });
    expect(page.path).toBe("Release.v2 2.md");
    await service.createFolder("team", "Other");
    await service.createPage("team", { folder: "Other", title: "Child" });
    expect(await service.moveFolder("team", "Other", "Release.v2 2")).toBe(
      "Release.v2 2 2",
    );
    await expect(
      service.writePage("team", "Release.v2.md", "Adopts the folder.\n"),
    ).rejects.toThrow("A folder already has this name.");
  }, 30_000);

  test("edits made while a page moves land at its new path", async () => {
    const { service, collab, clients, base } = await setup();
    await service.createPage("team", { title: "Plan", markdown: "One\n" });
    const a = new FakeClient("a", collab);
    clients.set("a", a);
    await collab.open("a", "team", "Plan.md", { name: "Ada" });
    a.hello();
    // A move is under way: what Ada types now is held, not saved at Plan.md.
    const release = await collab.fence("team", ["Plan.md"]);
    const paragraph = a.doc.getXmlFragment("default").get(0) as Y.XmlElement;
    (paragraph.get(0) as Y.XmlText).insert(3, " two");
    const moving = service.move("team", "Plan.md", "Roadmap.md");
    await tick(50);
    release();
    await moving;
    await tick(50);
    await collab.flush("team", []);
    const work = join(base, "work", "team");
    expect(await readFile(join(work, "Roadmap.md"), "utf8")).toBe("One two\n");
    expect(
      await readFile(join(work, "Plan.md"), "utf8").catch(() => null),
    ).toBe(null);
  }, 30_000);

  test("an edit held during a move survives its editor leaving", async () => {
    const { service, collab, clients, base } = await setup();
    await service.createPage("team", { title: "Plan", markdown: "One\n" });
    const a = new FakeClient("a", collab);
    clients.set("a", a);
    await collab.open("a", "team", "Plan.md", { name: "Ada" });
    a.hello();
    const release = await collab.fence("team", ["Plan.md"]);
    const paragraph = a.doc.getXmlFragment("default").get(0) as Y.XmlElement;
    (paragraph.get(0) as Y.XmlText).insert(3, " two");
    collab.close("a");
    await service.move("team", "Plan.md", "Roadmap.md");
    release();
    await tick(50);
    await collab.flush("team", []);
    expect(
      await readFile(join(base, "work", "team", "Roadmap.md"), "utf8"),
    ).toBe("One two\n");
  }, 30_000);

  test("edits held while a page moves to another space reach its new copy", async () => {
    const { service, collab, clients, base } = await setup();
    await service.createPage("user-ada", { title: "Plan", markdown: "One\n" });
    const a = new FakeClient("a", collab);
    clients.set("a", a);
    await collab.open("a", "user-ada", "Plan.md", { name: "Ada" });
    a.hello();
    const release = await collab.fence("user-ada", ["Plan.md"]);
    const paragraph = a.doc.getXmlFragment("default").get(0) as Y.XmlElement;
    (paragraph.get(0) as Y.XmlText).insert(3, " two");
    const moved = await service.moveToSpace(
      "user-ada",
      "Plan.md",
      "team",
      null,
    );
    release();
    expect(await readFile(join(base, "work", "team", moved), "utf8")).toBe(
      "One two\n",
    );
    expect(a.controls).toContainEqual({ t: "removed" });
    // An upload to the old page after the move has nowhere to go.
    await expect(
      service.saveAttachment("user-ada", "Plan.md", "a.png", new Uint8Array(1)),
    ).rejects.toThrow("Page moved or deleted.");
  }, 30_000);

  test("an upload leaves a subpage's folder slot free", async () => {
    const { service } = await setup();
    const plan = await service.createPage("team", { title: "Plan" });
    await service.createPage("team", {
      parent: plan.path,
      title: "diagram.png",
    });
    const saved = await service.saveAttachment(
      "team",
      plan.path,
      "diagram.png",
      new Uint8Array(1),
    );
    expect(saved.path).toBe("Plan/diagram 2.png");
  }, 30_000);

  for (const [name, stored] of [
    // The characters a stored name does not keep leave a dot in front.
    ["東京.v2.png", "Plan/v2.png"],
    ["...notes.pdf", "Plan/notes.pdf"],
    ["東京.png", "Plan/file.png"],
    [".png", "Plan/untitled.png"],
  ])
    test(`an upload named ${name} is stored where it can be read back`, async () => {
      const { service } = await setup();
      const plan = await service.createPage("team", { title: "Plan" });
      const bytes = new Uint8Array([1, 2, 3]);
      const saved = await service.saveAttachment(
        "team",
        plan.path,
        name,
        bytes,
      );
      expect(saved.path).toBe(stored);
      // The link the editor puts in the page leads back to the file.
      expect(resolveLink(plan.path, saved.link)).toBe(saved.path);
      const read = await service.readFile("team", saved.path);
      expect(read?.bytes).toEqual(bytes);
    }, 30_000);

  test("a wiki link follows a rename only when it points at the page", async () => {
    const { service } = await setup();
    await service.createFolder("team", "Design");
    await service.createFolder("team", "Sales");
    await service.createPage("team", { folder: "Design", title: "Roadmap" });
    await service.createPage("team", { folder: "Sales", title: "Roadmap" });
    // In Design, a bare [[Roadmap]] is its sibling.
    await service.createPage("team", {
      folder: "Design",
      title: "Index",
      markdown:
        "[[Sales/Roadmap]], [[Design/Roadmap#Goals]] and [[Roadmap]].\n",
    });
    await service.move("team", "Design/Roadmap.md", "Design/Strategy.md");
    expect((await service.read("team", "Design/Index.md")).markdown).toBe(
      "[[Sales/Roadmap]], [[Design/Strategy#Goals]] and [[Strategy]].\n",
    );
  }, 30_000);

  test("every batch held during a move to another space reaches the new copy", async () => {
    const { service, collab, clients, base } = await setup();
    await service.createPage("user-ada", { title: "Plan", markdown: "One\n" });
    const a = new FakeClient("a", collab);
    clients.set("a", a);
    await collab.open("a", "user-ada", "Plan.md", { name: "Ada" });
    a.hello();
    const text = () =>
      (a.doc.getXmlFragment("default").get(0) as Y.XmlElement).get(
        0,
      ) as Y.XmlText;
    const release = await collab.fence("user-ada", ["Plan.md"]);
    text().insert(3, " two");
    // Ada types again while the first batch is being written.
    const handOff = service.hooks.handOff!;
    let typed = false;
    service.hooks.handOff = (space, paths, write, commit) =>
      handOff(
        space,
        paths,
        async (path, markdown) => {
          if (!typed) {
            typed = true;
            text().insert(7, " three");
            await tick(10);
          }
          await write(path, markdown);
        },
        commit,
      );
    const moved = await service.moveToSpace(
      "user-ada",
      "Plan.md",
      "team",
      null,
    );
    release();
    expect(await readFile(join(base, "work", "team", moved), "utf8")).toBe(
      "One two three\n",
    );
    // Written before the source went: the commit that adds the page has it.
    const log = await git(["log", "-1", "--format=%s", "--", moved], {
      cwd: join(base, "work", "team"),
    });
    expect(log.stdout.trim()).toBe("Move Plan here");
  }, 30_000);

  test("a failed hand-off leaves the page and its edits where they were", async () => {
    const { service, collab, clients, base } = await setup();
    await service.createPage("user-ada", { title: "Plan", markdown: "One\n" });
    const a = new FakeClient("a", collab);
    clients.set("a", a);
    await collab.open("a", "user-ada", "Plan.md", { name: "Ada" });
    a.hello();
    const release = await collab.fence("user-ada", ["Plan.md"]);
    const paragraph = a.doc.getXmlFragment("default").get(0) as Y.XmlElement;
    (paragraph.get(0) as Y.XmlText).insert(3, " two");
    const handOff = service.hooks.handOff!;
    service.hooks.handOff = (space, paths, _write, commit) =>
      handOff(
        space,
        paths,
        async () => {
          throw new Error("disk full");
        },
        commit,
      );
    await expect(
      service.moveToSpace("user-ada", "Plan.md", "team", null),
    ).rejects.toThrow("disk full");
    release();
    expect((await service.tree("team")).map((e) => e.path)).toEqual([
      "Welcome.md",
    ]);
    await collab.flush("user-ada", []);
    expect(
      await readFile(join(base, "work", "user-ada", "Plan.md"), "utf8"),
    ).toBe("One two\n");
  }, 30_000);

  test("edits typed while the copy is committed reach it before the source goes", async () => {
    const { service, collab, clients, base } = await setup();
    await service.createPage("user-ada", { title: "Plan", markdown: "One\n" });
    const a = new FakeClient("a", collab);
    clients.set("a", a);
    await collab.open("a", "user-ada", "Plan.md", { name: "Ada" });
    a.hello();
    const paragraph = a.doc.getXmlFragment("default").get(0) as Y.XmlElement;
    const handOff = service.hooks.handOff!;
    let commits = 0;
    service.hooks.handOff = (space, paths, write, commit) =>
      handOff(space, paths, write, async () => {
        if (!commits++) (paragraph.get(0) as Y.XmlText).insert(3, " two");
        await tick(10);
        await commit();
      });
    const moved = await service.moveToSpace(
      "user-ada",
      "Plan.md",
      "team",
      null,
    );
    expect(commits).toBe(2);
    expect(await readFile(join(base, "work", "team", moved), "utf8")).toBe(
      "One two\n",
    );
    const status = await git(["status", "--porcelain"], {
      cwd: join(base, "work", "team"),
    });
    expect(status.stdout).toBe("");
  }, 30_000);

  test("edits whose push fails after the copy landed keep the source", async () => {
    const { service, collab, clients, base } = await setup();
    await service.tree("team");
    await service.createPage("user-ada", { title: "Plan", markdown: "One\n" });
    const a = new FakeClient("a", collab);
    clients.set("a", a);
    await collab.open("a", "user-ada", "Plan.md", { name: "Ada" });
    a.hello();
    const paragraph = a.doc.getXmlFragment("default").get(0) as Y.XmlElement;
    const refLock = join(
      base,
      "repos",
      "team.git",
      "refs",
      "heads",
      "main.lock",
    );
    const indexLock = join(base, "work", "team", ".git", "index.lock");
    const handOff = service.hooks.handOff!;
    let commits = 0;
    service.hooks.handOff = (space, paths, write, commit) =>
      handOff(space, paths, write, async () => {
        // Ada types while the copy is pushed; then Team's ref and its
        // checkout's index are both held by another git process.
        if (!commits++) (paragraph.get(0) as Y.XmlText).insert(3, " two");
        else {
          await writeFile(refLock, "");
          await writeFile(indexLock, "");
        }
        await commit();
      });
    await expect(
      service.moveToSpace("user-ada", "Plan.md", "team", null),
    ).rejects.toThrow();
    expect(commits).toBe(2);
    await rm(refLock);
    await rm(indexLock);
    // Ada's page and her last edit stay where they are.
    expect(a.controls).not.toContainEqual({ t: "removed" });
    await collab.flush("user-ada", []);
    expect(
      await readFile(join(base, "work", "user-ada", "Plan.md"), "utf8"),
    ).toBe("One two\n");
  }, 30_000);

  test("a failed commit of the copy leaves the page and its edits where they were", async () => {
    const { service, collab, clients, base } = await setup();
    await service.createPage("user-ada", { title: "Plan", markdown: "One\n" });
    const a = new FakeClient("a", collab);
    clients.set("a", a);
    await collab.open("a", "user-ada", "Plan.md", { name: "Ada" });
    a.hello();
    const release = await collab.fence("user-ada", ["Plan.md"]);
    const paragraph = a.doc.getXmlFragment("default").get(0) as Y.XmlElement;
    (paragraph.get(0) as Y.XmlText).insert(3, " two");
    const handOff = service.hooks.handOff!;
    let written = "";
    service.hooks.handOff = (space, paths, write) =>
      handOff(
        space,
        paths,
        async (path, markdown) => {
          written = markdown;
          await write(path, markdown);
        },
        async () => {
          throw new Error("commit failed");
        },
      );
    await expect(
      service.moveToSpace("user-ada", "Plan.md", "team", null),
    ).rejects.toThrow("commit failed");
    release();
    // The hand-off wrote the edit to the copy, which then went.
    expect(written).toBe("One two\n");
    expect((await service.tree("team")).map((e) => e.path)).toEqual([
      "Welcome.md",
    ]);
    const status = await git(["status", "--porcelain"], {
      cwd: join(base, "work", "team"),
    });
    expect(status.stdout).toBe("");
    // The editor is still in the page, and the edit saves where it is.
    expect(a.controls).not.toContainEqual({ t: "removed" });
    await collab.flush("user-ada", []);
    expect(
      await readFile(join(base, "work", "user-ada", "Plan.md"), "utf8"),
    ).toBe("One two\n");
  }, 30_000);

  test("a page under a move opens only once the move finishes", async () => {
    const { service, collab, clients } = await setup();
    await service.createPage("user-ada", { title: "Plan", markdown: "One\n" });
    // Nobody has the page open when the move starts.
    const release = await collab.fence("user-ada", ["Plan.md"]);
    const b = new FakeClient("b", collab);
    clients.set("b", b);
    const opened = collab.open("b", "user-ada", "Plan.md", { name: "Bo" });
    b.hello();
    await tick(20);
    expect(b.controls).toEqual([]);
    release();
    await opened;
    expect(b.controls[0]).toMatchObject({ t: "hello" });
    // The step 1 sent while waiting is answered once the room opens.
    await tick(20);
    expect(b.text()).toContain("One");
  }, 30_000);

  test("a page opened during a move to another space finds it gone", async () => {
    const { service, collab, clients } = await setup();
    await service.createPage("user-ada", { title: "Plan", markdown: "One\n" });
    const b = new FakeClient("b", collab);
    clients.set("b", b);
    let opened: Promise<void> | null = null;
    const handOff = service.hooks.handOff!;
    service.hooks.handOff = (space, paths, write, commit) =>
      handOff(space, paths, write, async () => {
        opened = collab.open("b", "user-ada", "Plan.md", { name: "Bo" });
        await tick(10);
        await commit();
      });
    await service.moveToSpace("user-ada", "Plan.md", "team", null);
    await opened;
    expect(b.controls).toContainEqual({
      t: "error",
      message: "Page not found.",
    });
  }, 30_000);

  test("a teammate opening the copy during a move waits for the moved edits", async () => {
    const { service, collab, clients } = await setup();
    await service.createPage("user-ada", { title: "Plan", markdown: "One\n" });
    const a = new FakeClient("a", collab);
    const b = new FakeClient("b", collab);
    clients.set("a", a);
    clients.set("b", b);
    await collab.open("a", "user-ada", "Plan.md", { name: "Ada" });
    a.hello();
    const release = await collab.fence("user-ada", ["Plan.md"]);
    const paragraph = a.doc.getXmlFragment("default").get(0) as Y.XmlElement;
    (paragraph.get(0) as Y.XmlText).insert(3, " two");
    // Bo opens the Team copy once it is on disk, before the hand-off.
    const handOff = service.hooks.handOff!;
    let opening: Promise<void> | null = null;
    let opened = false;
    service.hooks.handOff = (space, paths, write, commit) => {
      opening = collab.open("b", "team", "Plan.md", { name: "Bo" }).then(() => {
        opened = true;
      });
      return handOff(space, paths, write, commit);
    };
    await service.moveToSpace("user-ada", "Plan.md", "team", null);
    release();
    expect(opened).toBe(false);
    await opening;
    b.hello();
    expect(b.text()).toContain("One two");
  }, 30_000);

  test("a move whose copy cannot be pushed fails and keeps the source", async () => {
    const { service, collab, clients, base } = await setup();
    await service.tree("team");
    await service.createPage("user-ada", { title: "Plan", markdown: "One\n" });
    const a = new FakeClient("a", collab);
    clients.set("a", a);
    await collab.open("a", "user-ada", "Plan.md", { name: "Ada" });
    a.hello();
    const release = await collab.fence("user-ada", ["Plan.md"]);
    const paragraph = a.doc.getXmlFragment("default").get(0) as Y.XmlElement;
    (paragraph.get(0) as Y.XmlText).insert(3, " two");
    // The Team repository's main ref is locked: every push fails.
    const lock = join(base, "repos", "team.git", "refs", "heads", "main.lock");
    await writeFile(lock, "");
    const work = join(base, "work", "team");
    // While the move waits on the shared repository, the copy is nowhere a
    // teammate reads or a restart commits from.
    const handOff = service.hooks.handOff!;
    let checked = false;
    service.hooks.handOff = (space, paths, write, commit) =>
      handOff(space, paths, write, async () => {
        expect(
          (await git(["status", "--porcelain"], { cwd: work })).stdout,
        ).toBe("");
        await expect(service.read("team", "Plan.md")).rejects.toThrow();
        checked = true;
        await commit();
      });
    await expect(
      service.moveToSpace("user-ada", "Plan.md", "team", null),
    ).rejects.toThrow();
    expect(checked).toBe(true);
    release();
    await collab.flush("user-ada", []);
    expect(
      await readFile(join(base, "work", "user-ada", "Plan.md"), "utf8"),
    ).toBe("One two\n");
    expect((await service.tree("team")).map((e) => e.path)).toEqual([
      "Welcome.md",
    ]);
    // Nor is it in Team's history: nothing a teammate can read back, and
    // nothing for a later push to publish.
    expect(
      (await git(["log", "--all", "--format=%s"], { cwd: work })).stdout,
    ).not.toContain("Plan");
    expect(await service.history("team", "Plan.md")).toEqual([]);
    expect((await git(["status", "--porcelain"], { cwd: work })).stdout).toBe(
      "",
    );
    await rm(lock);
    await service.syncFromBare("team");
    const bare = ["--git-dir", join(base, "repos", "team.git")];
    expect(
      (await git([...bare, "log", "--format=%s", "main"])).stdout,
    ).not.toContain("Plan");
  }, 30_000);

  test("a page added under a moving page while it waits moves with its editor", async () => {
    const { service, collab, clients, base } = await setup();
    await service.createPage("team", { title: "Plan", markdown: "One\n" });
    const b = new FakeClient("b", collab);
    clients.set("b", b);
    // Q2 appears, and Bo starts typing in it, after the move has fenced
    // Plan's pages and before it takes the lock.
    const fence = service.hooks.fence!;
    let added = false;
    service.hooks.fence = async (space, paths) => {
      const release = await fence(space, paths);
      if (!added) {
        added = true;
        const q2 = await service.createPage("team", {
          parent: "Plan.md",
          title: "Q2",
          markdown: "Draft\n",
        });
        await collab.open("b", "team", q2.path, { name: "Bo" });
        b.hello();
        const paragraph = b.doc
          .getXmlFragment("default")
          .get(0) as Y.XmlElement;
        (paragraph.get(0) as Y.XmlText).insert(5, " two");
      }
      return release;
    };
    await service.move("team", "Plan.md", "Roadmap.md");
    // Bo's page follows the move, so his next edits save at its new path.
    expect(b.controls).toContainEqual({ t: "moved", path: "Roadmap/Q2.md" });
    const paragraph = b.doc.getXmlFragment("default").get(0) as Y.XmlElement;
    (paragraph.get(0) as Y.XmlText).insert(9, " three");
    await collab.flush("team", []);
    expect(
      await readFile(join(base, "work", "team", "Roadmap", "Q2.md"), "utf8"),
    ).toBe("Draft two three\n");
  }, 30_000);

  test("a move whose pages keep growing asks to be tried again", async () => {
    const { service, collab, base } = await setup();
    await service.createPage("team", { title: "Plan", markdown: "One\n" });
    // A new subpage appears every time the move fences Plan's pages.
    const fence = service.hooks.fence!;
    let added = 0;
    service.hooks.fence = async (space, paths) => {
      const release = await fence(space, paths);
      await service.createPage("team", {
        parent: "Plan.md",
        title: `Q${++added}`,
        markdown: "Draft\n",
      });
      return release;
    };
    await expect(service.move("team", "Plan.md", "Roadmap.md")).rejects.toThrow(
      "Try again",
    );
    expect(added).toBeGreaterThan(1);
    // Nothing moved: no page left the fence.
    const tree = (await service.tree("team")).map((e) => e.path);
    expect(tree).toContain("Plan.md");
    expect(tree).not.toContain("Roadmap.md");
    await collab.flush("team", []);
    expect(
      await readFile(join(base, "work", "team", "Plan", "Q1.md"), "utf8"),
    ).toBe("Draft\n");
  }, 30_000);

  test("a rename whose commit fails reaches history once git is free", async () => {
    const { service, base } = await setup();
    await service.createPage("team", { title: "Plan", markdown: "One\n" });
    // Another git process holds the checkout's index.
    const lock = join(base, "work", "team", ".git", "index.lock");
    await writeFile(lock, "");
    await service.move("team", "Plan.md", "Roadmap.md");
    // The first try again still finds git busy.
    await expect(service.flushCommits("team")).rejects.toThrow();
    await rm(lock);
    // No further edit: the pending rename is still tried.
    await service.flushCommits("team");
    const bare = ["--git-dir", join(base, "repos", "team.git")];
    const files = (await git([...bare, "ls-tree", "--name-only", "main"]))
      .stdout;
    expect(files).toContain("Roadmap.md");
    expect(files).not.toContain("Plan.md");
  }, 30_000);

  for (const folder of [false, true])
    test(`a ${folder ? "folder move" : "rename"} made while git is busy is still recorded apart from the links it rewrites`, async () => {
      const { service, base } = await setup();
      // The page is nothing but a link that the move rewrites.
      if (folder) await service.createFolder("team", "Notes");
      const { version } = await service.createPage(
        "team",
        folder
          ? {
              folder: "Notes",
              title: "Plan",
              markdown: "[Welcome](../Welcome.md)\n",
            }
          : { title: "Plan", markdown: "[Q1](Plan/Q1.md)\n" },
      );
      if (folder) await service.createFolder("team", "Archive");
      else await service.createPage("team", { parent: "Plan.md", title: "Q1" });
      const from = folder ? "Notes/Plan.md" : "Plan.md";
      const to = folder ? "Archive/Notes/Plan.md" : "Roadmap.md";
      // Another git process holds the checkout's index.
      const lock = join(base, "work", "team", ".git", "index.lock");
      await writeFile(lock, "");
      if (folder) await service.moveFolder("team", "Notes", "Archive/Notes");
      else await service.move("team", from, to);
      await expect(service.flushCommits("team")).rejects.toThrow();
      await rm(lock);
      await service.flushCommits("team");
      expect(await shared(base, to)).toBe(
        folder ? "[Welcome](../../Welcome.md)\n" : "[Q1](Roadmap/Q1.md)\n",
      );
      // The page is still the one made before the move.
      expect(await service.locate("team", from, version!)).toBe(to);
      const history = await service.history("team", to);
      expect(history.map((entry) => entry.sha)).toContain(version!);
    }, 30_000);

  for (const folder of [false, true])
    test(`a ${folder ? "folder move" : "rename"} that cannot be recorded on its own does not happen`, async () => {
      const { service, collab, clients, base } = await setup();
      if (folder) await service.createFolder("team", "Notes");
      const text = folder ? "[Welcome](../Welcome.md)\n" : "[Q1](Plan/Q1.md)\n";
      const { version } = await service.createPage("team", {
        ...(folder ? { folder: "Notes" } : {}),
        title: "Plan",
        markdown: text,
      });
      if (folder) await service.createFolder("team", "Archive");
      else await service.createPage("team", { parent: "Plan.md", title: "Q1" });
      const from = folder ? "Notes/Plan.md" : "Plan.md";
      const to = folder ? "Archive/Notes/Plan.md" : "Roadmap.md";
      const a = new FakeClient("a", collab);
      clients.set("a", a);
      await collab.open("a", "team", from, { name: "Ada" });
      a.hello();
      const move = () =>
        folder
          ? service.moveFolder("team", "Notes", "Archive/Notes")
          : service.move("team", from, to);
      // Another git process holds the checkout's branch: no commit can be
      // made, with git's index or beside it.
      const lock = join(base, "work", "team", ".git", "refs", "heads");
      await writeFile(join(lock, "main.lock"), "");
      await expect(move()).rejects.toThrow("Try again in a moment.");
      await tick(50);
      // Nothing moved, no link was rewritten, and no editor was told.
      const work = join(base, "work", "team");
      expect(await readFile(join(work, from), "utf8")).toBe(text);
      expect((await service.tree("team")).map((e) => e.path)).not.toContain(to);
      expect(a.controls).not.toContainEqual(
        expect.objectContaining({ t: "moved" }),
      );
      // Git has nothing left over from the try: a push that edits the
      // page is taken as it would have been.
      const status = await git(["status", "--porcelain"], { cwd: work });
      expect(status.stdout).toBe("");
      await rm(join(lock, "main.lock"));
      await pushFromOutside(base, (clone) =>
        writeFile(join(clone, from), `${text}\nBudget next.\n`),
      );
      await service.syncFromBare("team");
      await tick(50);
      expect(a.text()).toContain("Budget next.");
      // Once git is free the move goes through, as one page throughout.
      await move();
      await service.flushCommits("team");
      expect(await service.locate("team", from, version!)).toBe(to);
      const history = await service.history("team", to);
      expect(history.map((entry) => entry.sha)).toContain(version!);
    }, 30_000);

  test("a rename made beside a held index does not stop the space from opening after a restart", async () => {
    const { service, base } = await setup();
    const { version } = await service.createPage("team", {
      title: "Plan",
      markdown: "One\n",
    });
    const lock = join(base, "work", "team", ".git", "index.lock");
    await writeFile(lock, "");
    await service.move("team", "Plan.md", "Roadmap.md");
    await service.close();
    await rm(lock);
    // The index still has the page at its old path, behind the branch:
    // there is something to stage and, once staged, nothing to commit.
    const restarted = new DocsService({ base });
    const tree = (await restarted.tree("team")).map((e) => e.path);
    expect(tree).toContain("Roadmap.md");
    expect(tree).not.toContain("Plan.md");
    expect(await restarted.locate("team", "Plan.md", version!)).toBe(
      "Roadmap.md",
    );
    expect(await shared(base, "Roadmap.md")).toBe("One\n");
    await restarted.close();
  }, 30_000);

  test("a rename whose push fails still moves its open page", async () => {
    const { service, collab, clients, base } = await setup();
    await service.createPage("team", { title: "Plan", markdown: "One\n" });
    const a = new FakeClient("a", collab);
    clients.set("a", a);
    await collab.open("a", "team", "Plan.md", { name: "Ada" });
    a.hello();
    const lock = join(base, "repos", "team.git", "refs", "heads", "main.lock");
    await writeFile(lock, "");
    const release = await collab.fence("team", ["Plan.md"]);
    const paragraph = a.doc.getXmlFragment("default").get(0) as Y.XmlElement;
    (paragraph.get(0) as Y.XmlText).insert(3, " two");
    await service.move("team", "Plan.md", "Roadmap.md");
    release();
    await collab.flush("team", []);
    expect(
      await readFile(join(base, "work", "team", "Roadmap.md"), "utf8"),
    ).toBe("One two\n");
    // The rename reaches the shared repository once the lock clears.
    await rm(lock);
    await service.syncFromBare("team");
    const bare = ["--git-dir", join(base, "repos", "team.git")];
    expect(
      (await git([...bare, "ls-tree", "--name-only", "main"])).stdout,
    ).toContain("Roadmap.md");
  }, 30_000);

  test("links inside a page moved to another space follow its new name", async () => {
    const { service } = await setup();
    await service.createFolder("team", "Plan");
    const plan = await service.createPage("user-ada", { title: "Plan" });
    await service.createPage("user-ada", { parent: plan.path, title: "Q1" });
    const image = await service.saveAttachment(
      "user-ada",
      plan.path,
      "diagram.png",
      new Uint8Array(1),
    );
    await service.writePage(
      "user-ada",
      plan.path,
      `![d](${image.link})\n\n![[Plan/diagram.png|300]]\n\n[Q1](Plan/Q1.md) and [[Q1]].\n`,
    );
    const moved = await service.moveToSpace(
      "user-ada",
      plan.path,
      "team",
      null,
    );
    expect(moved).toBe("Plan 2.md");
    expect((await service.read("team", moved)).markdown).toBe(
      "![d](Plan%202/diagram.png)\n\n![[Plan 2/diagram.png|300]]\n\n[Q1](Plan%202/Q1.md) and [[Q1]].\n",
    );
  }, 30_000);

  test("a wiki link that would find another page after a move gets its path", async () => {
    const { service } = await setup();
    await service.createFolder("team", "Design");
    await service.createFolder("team", "Sales");
    await service.createFolder("team", "Product");
    await service.createPage("team", { folder: "Design", title: "Roadmap" });
    await service.createPage("team", { folder: "Sales", title: "Roadmap" });
    await service.createPage("team", {
      folder: "Design",
      title: "Index",
      markdown: "See [[Roadmap]].\n",
    });
    await service.move("team", "Design/Roadmap.md", "Product/Roadmap.md");
    expect((await service.read("team", "Design/Index.md")).markdown).toBe(
      "See [[Product/Roadmap]].\n",
    );
  }, 30_000);

  test("a respelled wiki link that a sibling folder shadows is rooted", async () => {
    const { service } = await setup();
    for (const folder of ["Design", "Sales", "Product", "Design/Product"])
      await service.createFolder("team", folder);
    await service.createPage("team", { folder: "Design", title: "Roadmap" });
    await service.createPage("team", { folder: "Sales", title: "Roadmap" });
    await service.createPage("team", {
      folder: "Design/Product",
      title: "Roadmap",
    });
    await service.createPage("team", {
      folder: "Design",
      title: "Index",
      markdown: "See [[Roadmap]].\n",
    });
    await service.move("team", "Design/Roadmap.md", "Product/Roadmap.md");
    expect((await service.read("team", "Design/Index.md")).markdown).toBe(
      "See [[/Product/Roadmap]].\n",
    );
    expect(
      await service.resolve("team", "/Product/Roadmap", "Design/Index.md"),
    ).toBe("Product/Roadmap.md");
  }, 30_000);

  test("a page renamed to a title ending in .md keeps its links", async () => {
    const { service } = await setup();
    await service.createPage("team", { title: "Roadmap" });
    await service.createPage("team", {
      title: "Index",
      markdown: "See [[Roadmap]].\n",
    });
    // The title field appends .md to the title it is given.
    await service.move("team", "Roadmap.md", "Release.md.md");
    expect((await service.read("team", "Index.md")).markdown).toBe(
      "See [[/Release.md.md]].\n",
    );
    expect(await service.resolve("team", "/Release.md.md", "Index.md")).toBe(
      "Release.md.md",
    );
  }, 30_000);

  test("Plan.MD and Plan.md are one name", async () => {
    const { service } = await setup();
    await service.writePage("team", "Plan.MD", "Upper.\n");
    const page = await service.createPage("team", { title: "Plan" });
    expect(page.path).toBe("Plan 2.md");
    await expect(
      service.writePage("team", "Plan.md", "Lower.\n"),
    ).rejects.toThrow("A page already has this name.");
  }, 30_000);

  test("a written page is found by its version after moves, never at a reused path", async () => {
    const { service, base } = await setup();
    const created = await service.createPage("team", {
      title: "Plan",
      markdown: "One\n",
    });
    expect(created.version).toMatch(/^[0-9a-f]{40}$/);
    const version = created.version!;
    expect(await service.locate("team", "Plan.md", version)).toBe("Plan.md");
    await service.move("team", "Plan.md", "Q1 Plan.md");
    // Someone makes a new page where the old one was.
    const reused = await service.createPage("team", {
      title: "Plan",
      markdown: "Other\n",
    });
    expect(reused.path).toBe("Plan.md");
    expect(await service.locate("team", "Plan.md", version)).toBe("Q1 Plan.md");
    // The new page's own version finds the new page.
    expect(await service.locate("team", "Plan.md", reused.version!)).toBe(
      "Plan.md",
    );
    // A rename pushed straight to the shared repository is followed too.
    const clone = join(base, "clone");
    await git(["clone", "-q", join(base, "repos", "team.git"), clone]);
    await git(["mv", "Q1 Plan.md", "Q2 Plan.md"], { cwd: clone });
    await git(["commit", "-qm", "Rename"], {
      cwd: clone,
      env: {
        GIT_AUTHOR_NAME: "S",
        GIT_AUTHOR_EMAIL: "s@example.test",
        GIT_COMMITTER_NAME: "S",
        GIT_COMMITTER_EMAIL: "s@example.test",
      },
    });
    await git(["push", "-q", "origin", "main"], { cwd: clone });
    await service.syncFromBare("team");
    expect(await service.locate("team", "Plan.md", version)).toBe("Q2 Plan.md");
    // In the trash, it is gone.
    await service.remove("team", "Q2 Plan.md");
    expect(await service.locate("team", "Plan.md", version)).toBeNull();
    // A path the version never had is no page of it.
    expect(await service.locate("team", "Other.md", version)).toBeNull();
  }, 30_000);

  test("a push that moves a page and reuses its path in one commit opens neither", async () => {
    const { service, base } = await setup();
    const { version } = await service.createPage("team", {
      title: "Plan",
      markdown:
        "# Plan\n\nShip the sync design in March.\n\nThen the server.\n",
    });
    const clone = join(base, "clone");
    await git(["clone", "-q", join(base, "repos", "team.git"), clone]);
    await git(["mv", "Plan.md", "Q1 Plan.md"], { cwd: clone });
    await writeFile(join(clone, "Plan.md"), "A different page.\n");
    await git(["add", "-A"], { cwd: clone });
    await git(["commit", "-qm", "Move and replace"], {
      cwd: clone,
      env: {
        GIT_AUTHOR_NAME: "S",
        GIT_AUTHOR_EMAIL: "s@example.test",
        GIT_COMMITTER_NAME: "S",
        GIT_COMMITTER_EMAIL: "s@example.test",
      },
    });
    await git(["push", "-q", "origin", "main"], { cwd: clone });
    await service.syncFromBare("team");
    // Git reads it as an edit of Plan.md plus a copy: which file the page
    // became is unclear, so no file is it.
    expect(await service.locate("team", "Plan.md", version!)).toBeNull();
  }, 30_000);

  test("a push that moves a page, rewrites it and reuses its path opens neither", async () => {
    const { service, base } = await setup();
    const { version } = await service.createPage("team", {
      title: "Plan",
      markdown:
        "# Plan\n\nShip the sync design in March.\n\nThen the server.\n",
    });
    const clone = join(base, "clone");
    await git(["clone", "-q", join(base, "repos", "team.git"), clone]);
    // The moved page shares nothing with what it was, so git sees an edit
    // of Plan.md and a new Q1 Plan.md, not a move or a copy.
    await git(["mv", "Plan.md", "Q1 Plan.md"], { cwd: clone });
    await writeFile(join(clone, "Q1 Plan.md"), "Rewritten from scratch.\n");
    // The new page keeps the old heading.
    await writeFile(join(clone, "Plan.md"), "# Plan\n\nRun an April pilot.\n");
    await git(["add", "-A"], { cwd: clone });
    await git(["commit", "-qm", "Move, rewrite and replace"], {
      cwd: clone,
      env: {
        GIT_AUTHOR_NAME: "S",
        GIT_AUTHOR_EMAIL: "s@example.test",
        GIT_COMMITTER_NAME: "S",
        GIT_COMMITTER_EMAIL: "s@example.test",
      },
    });
    await git(["push", "-q", "origin", "main"], { cwd: clone });
    await service.syncFromBare("team");
    expect(await service.locate("team", "Plan.md", version!)).toBeNull();
  }, 30_000);

  test("a push that edits a page and adds another opens neither", async () => {
    const { service, base } = await setup();
    const { version } = await service.createPage("team", {
      title: "Plan",
      markdown: "# Plan\n\nShip it.\n\n- Server\n- Client\n",
    });
    const clone = join(base, "clone");
    await git(["clone", "-q", join(base, "repos", "team.git"), clone]);
    await writeFile(
      join(clone, "Plan.md"),
      "# Plan\n\nShip it in March.\n\n- Server\n- Client\n",
    );
    await writeFile(join(clone, "Notes.md"), "Unrelated notes.\n");
    await git(["add", "-A"], { cwd: clone });
    await git(["commit", "-qm", "Edit and add"], {
      cwd: clone,
      env: {
        GIT_AUTHOR_NAME: "S",
        GIT_AUTHOR_EMAIL: "s@example.test",
        GIT_COMMITTER_NAME: "S",
        GIT_COMMITTER_EMAIL: "s@example.test",
      },
    });
    await git(["push", "-q", "origin", "main"], { cwd: clone });
    await service.syncFromBare("team");
    // From outside, an edit beside a new page reads the same as a move with
    // the old path reused, so it is neither.
    expect(await service.locate("team", "Plan.md", version!)).toBeNull();
  }, 30_000);

  test("an edit saved beside a page Docs creates keeps the page", async () => {
    const { service } = await setup();
    const { version } = await service.createPage("team", {
      title: "Plan",
      markdown: "# Plan\n\nShip it.\n",
    });
    // Someone's edit is waiting for its batch commit when a page is
    // created beside it.
    await service.savePage("team", () => "Plan.md", "Rewritten.\n", [
      { name: "Ada" },
    ]);
    await service.createPage("team", { title: "Notes", markdown: "Hi\n" });
    expect(await service.locate("team", "Plan.md", version!)).toBe("Plan.md");
  }, 30_000);

  /** Push a commit to the shared repository as another session would. */
  async function pushFromOutside(
    base: string,
    change: (clone: string) => Promise<void>,
    committer = "s@example.test",
  ) {
    const clone = join(base, `clone-${Math.random().toString(36).slice(2)}`);
    await git(["clone", "-q", join(base, "repos", "team.git"), clone]);
    await change(clone);
    await git(["add", "-A"], { cwd: clone });
    await git(["commit", "-qm", "From outside"], {
      cwd: clone,
      env: {
        GIT_AUTHOR_NAME: "S",
        GIT_AUTHOR_EMAIL: "s@example.test",
        GIT_COMMITTER_NAME: "S",
        GIT_COMMITTER_EMAIL: committer,
      },
    });
    await git(["push", "-q", "origin", "main"], { cwd: clone });
  }

  const moveRewriteReplace = async (clone: string) => {
    await git(["mv", "Plan.md", "Q1 Plan.md"], { cwd: clone });
    await writeFile(join(clone, "Q1 Plan.md"), "Rewritten from scratch.\n");
    await writeFile(join(clone, "Plan.md"), "# Plan\n\nRun an April pilot.\n");
  };

  test("a push naming the Docs committer is still a push from outside", async () => {
    const { service, base } = await setup();
    const { version } = await service.createPage("team", {
      title: "Plan",
      markdown: "# Plan\n\nLaunch in March.\n",
    });
    await pushFromOutside(
      base,
      moveRewriteReplace,
      "docs-service@opensession.local",
    );
    await service.syncFromBare("team");
    expect(await service.locate("team", "Plan.md", version!)).toBeNull();
  }, 30_000);

  /** Open Plan.md by path in a new connection; the text it gets. */
  async function reopened(
    collab: DocsCollab,
    clients: Map<string, FakeClient>,
  ): Promise<string> {
    const c = new FakeClient(`c-${clients.size}`, collab);
    clients.set(c.id, c);
    await collab.open(c.id, "team", "Plan.md", { name: "Cy" });
    c.hello();
    await tick(20);
    return c.text();
  }

  test("a push that makes a page unclear sends a pinned editor away and one by path to a new room", async () => {
    const { service, collab, clients, closes, base } = await setup();
    const { version } = await service.createPage("team", {
      title: "Plan",
      markdown: "# Plan\n\nLaunch in March.\n",
    });
    const a = new FakeClient("a", collab);
    const b = new FakeClient("b", collab);
    clients.set("a", a);
    clients.set("b", b);
    await collab.open(
      "a",
      "team",
      "Plan.md",
      { name: "Ada" },
      {
        path: "Plan.md",
        version: version!,
      },
    );
    a.hello();
    await collab.open("b", "team", "Plan.md", { name: "Bo" });
    b.hello();
    await pushFromOutside(base, moveRewriteReplace);
    await service.syncFromBare("team");
    await tick(50);
    expect(a.controls).toContainEqual({
      t: "error",
      message: "This page was deleted, moved out of this space, or replaced.",
    });
    // Bo opened the path: he reconnects and starts over on what is there.
    expect(b.controls).not.toContainEqual(
      expect.objectContaining({ t: "error" }),
    );
    expect(closes.get("b")).toBe(4409);
    expect(await reopened(collab, clients)).toContain("Run an April pilot");
    // Ada's typing goes nowhere.
    const paragraph = a.doc.getXmlFragment("default").get(1) as Y.XmlElement;
    (paragraph.get(0) as Y.XmlText).insert(0, "Ada was here. ");
    await collab.flush("team", []);
    expect(
      await readFile(join(base, "work", "team", "Plan.md"), "utf8"),
    ).not.toContain("Ada was here");
  }, 30_000);

  test("a pinned editor leaves when one push deletes its page and makes a new one there", async () => {
    const { service, collab, clients, closes, base } = await setup();
    const { version } = await service.createPage("team", {
      title: "Plan",
      markdown: "# Plan\n\nLaunch in March.\n",
    });
    const a = new FakeClient("a", collab);
    const b = new FakeClient("b", collab);
    clients.set("a", a);
    clients.set("b", b);
    await collab.open(
      "a",
      "team",
      "Plan.md",
      { name: "Ada" },
      { path: "Plan.md", version: version! },
    );
    a.hello();
    await collab.open("b", "team", "Plan.md", { name: "Bo" });
    b.hello();
    // Two commits in one push: the page goes, then an unrelated page takes
    // its path. Across the push the file only looks edited.
    const clone = join(base, "clone-replace");
    await git(["clone", "-q", join(base, "repos", "team.git"), clone]);
    const env = {
      GIT_AUTHOR_NAME: "S",
      GIT_AUTHOR_EMAIL: "s@example.test",
      GIT_COMMITTER_NAME: "S",
      GIT_COMMITTER_EMAIL: "s@example.test",
    };
    await git(["rm", "-q", "Plan.md"], { cwd: clone });
    await git(["commit", "-qm", "Delete Plan"], { cwd: clone, env });
    await writeFile(join(clone, "Plan.md"), "# Plan\n\nRun an April pilot.\n");
    await git(["add", "Plan.md"], { cwd: clone });
    await git(["commit", "-qm", "New Plan"], { cwd: clone, env });
    await git(["push", "-q", "origin", "main"], { cwd: clone });
    await service.syncFromBare("team");
    await tick(50);
    expect(await service.locate("team", "Plan.md", version!)).toBeNull();
    // Ada's card was the deleted page: it leaves rather than edit the new one.
    expect(a.controls).toContainEqual({
      t: "error",
      message: "This page was deleted, moved out of this space, or replaced.",
    });
    // Bo opened the path: he reconnects and starts over on what is there.
    expect(b.controls).not.toContainEqual(
      expect.objectContaining({ t: "error" }),
    );
    expect(closes.get("b")).toBe(4409);
    expect(await reopened(collab, clients)).toContain("Run an April pilot");
  }, 30_000);

  /** Push two commits from outside: `Plan.md` deleted, then a new
   *  `Plan.md` with `markdown`. */
  async function pushReplacement(base: string, markdown: string) {
    const clone = join(base, `clone-${Math.random().toString(36).slice(2)}`);
    await git(["clone", "-q", join(base, "repos", "team.git"), clone]);
    const env = {
      GIT_AUTHOR_NAME: "S",
      GIT_AUTHOR_EMAIL: "s@example.test",
      GIT_COMMITTER_NAME: "S",
      GIT_COMMITTER_EMAIL: "s@example.test",
    };
    await git(["rm", "-q", "Plan.md"], { cwd: clone });
    await git(["commit", "-qm", "Delete Plan"], { cwd: clone, env });
    await writeFile(join(clone, "Plan.md"), markdown);
    await git(["add", "Plan.md"], { cwd: clone });
    await git(["commit", "-qm", "New Plan"], { cwd: clone, env });
    await git(["push", "-q", "origin", "main"], { cwd: clone });
  }

  /** Push one commit per step from a clone of the shared repository,
   *  dated `date` when the machine they come from has its clock off. */
  async function pushSteps(
    base: string,
    steps: ((clone: string) => Promise<void>)[],
    date?: string,
  ) {
    const clone = join(base, `clone-${Math.random().toString(36).slice(2)}`);
    await git(["clone", "-q", join(base, "repos", "team.git"), clone]);
    const env = {
      GIT_AUTHOR_NAME: "S",
      GIT_AUTHOR_EMAIL: "s@example.test",
      GIT_COMMITTER_NAME: "S",
      GIT_COMMITTER_EMAIL: "s@example.test",
      ...(date ? { GIT_AUTHOR_DATE: date, GIT_COMMITTER_DATE: date } : {}),
    };
    for (const step of steps) {
      await step(clone);
      await git(["add", "-A"], { cwd: clone });
      await git(["commit", "-qm", "Step"], { cwd: clone, env });
    }
    await git(["push", "-q", "origin", "main"], { cwd: clone });
  }

  /** Give the checkout a commit the shared repository lacks, so taking a
   *  push makes a merge. */
  async function divergeCheckout(base: string) {
    const work = join(base, "work", "team");
    await writeFile(join(work, "Other.md"), "# Other\n");
    await git(["add", "Other.md"], { cwd: work });
    await git(["commit", "-qm", "Local"], { cwd: work });
  }

  test("a path through a hidden folder or file is not one Docs opens", async () => {
    const { service, collab, clients, closes, base } = await setup();
    await service.createPage("team", { title: "Plan", markdown: "One\n" });
    // As a push from outside could leave one in the checkout.
    const work = join(base, "work", "team");
    await mkdir(join(work, ".archive"), { recursive: true });
    await writeFile(join(work, ".archive", "Old.md"), "Hidden.\n");
    await writeFile(join(work, ".draft.md"), "Hidden.\n");
    for (const path of [".archive/Old.md", ".draft.md", "Plan/.notes/Q1.md"]) {
      await expect(service.read("team", path)).rejects.toThrow("not allowed");
      await expect(service.readFile("team", path)).rejects.toThrow(
        "not allowed",
      );
      await expect(
        service.writePage("team", path, "Overwritten.\n"),
      ).rejects.toThrow("not allowed");
      await expect(service.move("team", "Plan.md", path)).rejects.toThrow(
        "not allowed",
      );
      const a = new FakeClient(path, collab);
      clients.set(path, a);
      await collab.open(path, "team", path, { name: "Ada" });
      expect(closes.get(path)).toBe(4404);
    }
    expect(collab["rooms"].size).toBe(0);
    expect(await readFile(join(work, ".archive", "Old.md"), "utf8")).toBe(
      "Hidden.\n",
    );
    expect((await service.tree("team")).map((e) => e.path)).toContain(
      "Plan.md",
    );
  }, 30_000);

  for (const target of [
    "Plan.txt",
    ".trash/Plan.md",
    ".obsidian/Plan.md",
    ".archive/Plan.md",
    "Notes/.Plan.md",
  ])
    test(`a page a push renames to ${target} ends for its editors`, async () => {
      const { service, collab, clients, closes, base } = await setup();
      const { version } = await service.createPage("team", {
        title: "Plan",
        markdown: "# Plan\n\nLaunch in March.\n",
      });
      const a = new FakeClient("a", collab);
      const b = new FakeClient("b", collab);
      clients.set("a", a);
      clients.set("b", b);
      await collab.open(
        "a",
        "team",
        "Plan.md",
        { name: "Ada" },
        { path: "Plan.md", version: version! },
      );
      a.hello();
      await collab.open("b", "team", "Plan.md", { name: "Bo" });
      b.hello();
      await divergeCheckout(base);
      await pushSteps(base, [
        async (clone) => {
          await mkdir(join(clone, dirname(target)), { recursive: true });
          await git(["mv", "Plan.md", target], { cwd: clone });
        },
      ]);
      await service.syncFromBare("team");
      await tick(50);
      expect(await service.locate("team", "Plan.md", version!)).toBeNull();
      // Nobody is left editing a page that is no longer one.
      expect(closes.has("a")).toBe(true);
      expect(closes.has("b")).toBe(true);
      expect(collab["rooms"].size).toBe(0);
    }, 30_000);

  test("a push that deletes a page Docs just edited ends the page, and no retry brings it back", async () => {
    const { service, collab, clients, base } = await setup();
    await service.createPage("team", {
      title: "Plan",
      markdown: "# Plan\n\nLaunch in March.\n",
    });
    const a = new FakeClient("a", collab);
    clients.set("a", a);
    await collab.open("a", "team", "Plan.md", { name: "Ada" });
    a.hello();
    await tick(20);
    await pushSteps(base, [
      async (clone) => {
        await git(["rm", "-q", "Plan.md"], { cwd: clone });
        await writeFile(
          join(clone, "Welcome.md"),
          "# Welcome\n\nChanged outside.\n",
        );
      },
    ]);
    // An edit to the page is committed here before Docs hears of the push:
    // git cannot merge an edit with a deletion on its own.
    const paragraph = a.doc.getXmlFragment("default").get(1) as Y.XmlElement;
    (paragraph.get(0) as Y.XmlText).insert(0, "Typed. ");
    await collab.flush("team", []);
    // The commit, then what a retry of it would do.
    await service.flushCommits("team").catch(() => {});
    await service.flushCommits("team").catch(() => {});
    await service.syncFromBare("team").catch(() => {});
    await tick(50);
    const work = join(base, "work", "team");
    const merging = await git(["rev-parse", "-q", "--verify", "MERGE_HEAD"], {
      cwd: work,
      check: false,
    });
    expect(merging.code).not.toBe(0);
    expect(await lstat(join(work, "Plan.md")).catch(() => null)).toBeNull();
    expect(await readFile(join(work, "Welcome.md"), "utf8")).toContain(
      "Changed outside.",
    );
    const shared = await git([
      "--git-dir",
      join(base, "repos", "team.git"),
      "ls-tree",
      "--name-only",
      "main",
    ]);
    expect(shared.stdout).not.toContain("Plan.md");
    expect(a.controls).toContainEqual({ t: "removed" });
  }, 30_000);

  test("a link pushed into a space is never followed, and leaves the space", async () => {
    const { service, base } = await setup();
    await service.tree("team");
    // A file outside the space, as another person's Private page is.
    const secret = join(base, "secret.md");
    await writeFile(secret, "# Secret\n\nSalary bands 42.\n");
    await mkdir(join(base, "outside"));
    await writeFile(join(base, "outside", "Pay.md"), "Salary bands 42.\n");
    await pushSteps(base, [
      async (clone) => {
        await symlink(secret, join(clone, "Leak.md"));
        await symlink(join(base, "outside"), join(clone, "Out"));
      },
    ]);
    await service.syncFromBare("team");
    const work = join(base, "work", "team");
    expect(await lstat(join(work, "Leak.md")).catch(() => null)).toBeNull();
    expect(await lstat(join(work, "Out")).catch(() => null)).toBeNull();
    for (const path of ["Leak.md", "Out/Pay.md"]) {
      expect(await service.readSource("team", path)).toBeNull();
      expect(await service.readFile("team", path)).toBeNull();
      await expect(service.read("team", path)).rejects.toThrow();
    }
    expect(
      JSON.stringify(await service.search(["team"], "Salary")),
    ).not.toContain("Salary");
    const shared = await git([
      "--git-dir",
      join(base, "repos", "team.git"),
      "ls-tree",
      "--name-only",
      "main",
    ]);
    expect(shared.stdout).not.toContain("Leak.md");
    expect(shared.stdout).not.toContain("Out");
  }, 30_000);

  test("removing a pushed link leaves a page whose name its name matches as a pattern", async () => {
    const { service, base } = await setup();
    await service.createPage("team", {
      title: "Release 1",
      markdown: "Notes.\n",
    });
    await service.flushCommits("team");
    const secret = join(base, "secret.md");
    await writeFile(secret, "Salary bands 42.\n");
    await pushSteps(base, [
      async (clone) => {
        await symlink(secret, join(clone, "Release [1].md"));
      },
    ]);
    await service.syncFromBare("team");
    const work = join(base, "work", "team");
    expect(
      await lstat(join(work, "Release [1].md")).catch(() => null),
    ).toBeNull();
    expect(await readFile(join(work, "Release 1.md"), "utf8")).toBe("Notes.\n");
    const shared = await git([
      "--git-dir",
      join(base, "repos", "team.git"),
      "ls-tree",
      "--name-only",
      "main",
    ]);
    expect(shared.stdout).toContain("Release 1.md");
    expect(shared.stdout).not.toContain("Release [1].md");
  }, 30_000);

  test("a page's history is its own, not that of a page its name matches as a pattern", async () => {
    const { service, base } = await setup();
    await service.createPage("team", {
      title: "Release 1",
      markdown: "One.\n",
    });
    await service.writePage("team", "Release 1.md", "One, edited.\n");
    // Docs never makes a name with brackets; a push can.
    await pushSteps(base, [
      async (clone) => {
        await writeFile(join(clone, "Release [1].md"), "Bracketed.\n");
      },
    ]);
    await service.syncFromBare("team");
    const history = await service.history("team", "Release [1].md");
    expect(history.map((entry) => entry.message)).toEqual(["Step"]);
  }, 30_000);

  /**
   * Push a merge commit. Its first line makes one commit, `main` (by
   * default adding Main.md). The merged-in line starts at `fork` and makes
   * one commit per step in `side` (by default one that adds Side.md);
   * `more` is further lines merged in the same commit. `resolve` changes
   * the merge commit itself, and `after` is committed on top of it.
   */
  async function pushMerge(
    base: string,
    steps: {
      resolve?: (clone: string) => Promise<void>;
      main?: (clone: string) => Promise<void>;
      side?: ((clone: string) => Promise<void>)[];
      more?: ((clone: string) => Promise<void>)[][];
      after?: (clone: string) => Promise<void>;
      fork?: string;
    },
  ) {
    const clone = await mkdtemp(join(base, "clone-merge-"));
    await git(["clone", "-q", join(base, "repos", "team.git"), clone]);
    const env = {
      GIT_AUTHOR_NAME: "S",
      GIT_AUTHOR_EMAIL: "s@example.test",
      GIT_COMMITTER_NAME: "S",
      GIT_COMMITTER_EMAIL: "s@example.test",
    };
    const commit = async (message: string) => {
      await git(["add", "-A"], { cwd: clone });
      await git(["commit", "-qm", message], { cwd: clone, env });
    };
    const lines = [
      steps.side ?? [
        (dir: string) => writeFile(join(dir, "Side.md"), "# Side\n"),
      ],
      ...(steps.more ?? []),
    ];
    for (const [index, line] of lines.entries()) {
      await git(
        ["checkout", "-q", "-b", `side-${index}`, steps.fork ?? "origin/main"],
        { cwd: clone },
      );
      for (const step of line) {
        await step(clone);
        await commit("Side");
      }
    }
    await git(["checkout", "-q", "main"], { cwd: clone });
    if (steps.main) await steps.main(clone);
    else await writeFile(join(clone, "Main.md"), "# Main\n");
    await commit("Main");
    // A merge that stops on a conflict is left for `resolve` to settle.
    await git(
      [
        "merge",
        "-q",
        "--no-ff",
        "--no-commit",
        ...lines.map((_, index) => `side-${index}`),
      ],
      { cwd: clone, env, check: !steps.resolve },
    );
    await steps.resolve?.(clone);
    await git(["add", "-A"], { cwd: clone });
    await git(["commit", "-qm", "Merge", "--allow-empty"], { cwd: clone, env });
    if (steps.after) {
      await steps.after(clone);
      await commit("After the merge");
    }
    await git(["push", "-q", "origin", "main"], { cwd: clone });
  }

  /** A page with an editor on it that has typed "Soon. " and not saved. */
  async function planWithUnsavedEdit(pinned: boolean) {
    const made = await setup();
    const { service, collab, clients } = made;
    const markdown = "# Plan\n\nLaunch in March.\n";
    const { version } = await service.createPage("team", {
      title: "Plan",
      markdown,
    });
    const a = new FakeClient("a", collab);
    clients.set("a", a);
    await collab.open(
      "a",
      "team",
      "Plan.md",
      { name: "Ada" },
      pinned ? { path: "Plan.md", version: version! } : undefined,
    );
    a.hello();
    const paragraph = a.doc.getXmlFragment("default").get(1) as Y.XmlElement;
    (paragraph.get(0) as Y.XmlText).insert(0, "Soon. ");
    return { ...made, a, markdown, version: version! };
  }

  const PAGE_ENDED = {
    t: "error",
    message: "This page was deleted, moved out of this space, or replaced.",
  };

  /** The tip of the line the merge pushed last brought in. */
  async function mergedTip(base: string) {
    const { stdout } = await git(["rev-parse", "main^2"], {
      cwd: join(base, "repos", "team.git"),
    });
    return stdout.trim();
  }

  const addNotes = (clone: string) =>
    writeFile(join(clone, "Notes.md"), "# Notes\n");

  test("a page keeps its editor and its versions when a line is merged a second time", async () => {
    const { service, collab, closes, base, a, version } =
      await planWithUnsavedEdit(false);
    await collab.flush("team", []);
    await service.flushCommits("team");
    // A line that adds a page of its own is merged, goes on, and is
    // merged again: where the two then parted is the line's own tip from
    // the first merge. By the second time it added a line to Plan.md.
    await pushMerge(base, { side: [addNotes] });
    await service.syncFromBare("team");
    await pushMerge(base, {
      fork: await mergedTip(base),
      main: (clone) => writeFile(join(clone, "Later.md"), "# Later\n"),
      side: [
        (clone) => writeFile(join(clone, "Ideas.md"), "# Ideas\n"),
        async (clone) => {
          const file = join(clone, "Plan.md");
          await writeFile(
            file,
            `${await readFile(file, "utf8")}\nBudget next.\n`,
          );
        },
      ],
    });
    await service.syncFromBare("team");
    await tick(50);
    expect(closes.has("a")).toBe(false);
    expect(a.controls).not.toContainEqual(PAGE_ENDED);
    expect(a.text()).toContain("Budget next.");
    expect(await service.locate("team", "Plan.md", version)).toBe("Plan.md");
    const history = await service.history("team", "Plan.md");
    expect(history.map((entry) => entry.sha)).toContain(version);
    expect(await service.version("team", "Plan.md", version)).toBe(
      "# Plan\n\nLaunch in March.\n",
    );
  }, 30_000);

  for (const merged of [false, true])
    test(`a page renamed and rewritten ${merged ? "on a line merged in" : "on the main line"} between two merges of another is followed to where the second puts it`, async () => {
      const { service, collab, closes, base, a, version } =
        await planWithUnsavedEdit(false);
      await collab.flush("team", []);
      await service.flushCommits("team");
      await pushMerge(base, { side: [addNotes] });
      const tip = await mergedTip(base);
      // The page is renamed, then its text replaced: the two ends no longer
      // look like one file to git.
      const rewritten = "# Roadmap\n\nEverything here is new.\n";
      const steps = [
        (clone: string) =>
          rename(join(clone, "Plan.md"), join(clone, "Roadmap.md")),
        (clone: string) => writeFile(join(clone, "Roadmap.md"), rewritten),
      ];
      // Merged in from a line of their own, the two show on the main line
      // as one page gone and another made.
      if (merged)
        await pushMerge(base, {
          main: (clone) => writeFile(join(clone, "Mid.md"), "# Mid\n"),
          side: steps,
        });
      // Pushed straight to it, they are dated years back here (a clock that
      // was off): by date they come before the page was made, and its
      // history has to be read in the commits' own order.
      else await pushSteps(base, steps, "2001-01-01T00:00:00Z");
      await service.syncFromBare("team");
      await tick(50);
      expect(a.controls).toContainEqual({ t: "moved", path: "Roadmap.md" });
      // The line, which still has Plan.md as it was, is merged again, and
      // the merge itself moves the page back to Plan.md.
      await pushMerge(base, {
        fork: tip,
        main: (clone) => writeFile(join(clone, "Later.md"), "# Later\n"),
        side: [(clone) => writeFile(join(clone, "Ideas.md"), "# Ideas\n")],
        resolve: (clone) =>
          rename(join(clone, "Roadmap.md"), join(clone, "Plan.md")),
      });
      await service.syncFromBare("team");
      await tick(50);
      expect(closes.has("a")).toBe(false);
      expect(a.controls).not.toContainEqual({ t: "removed" });
      expect(a.controls.at(-1)).toEqual({ t: "moved", path: "Plan.md" });
      expect(a.text()).toContain("Everything here is new.");
      expect(await service.locate("team", "Plan.md", version)).toBe("Plan.md");
      const history = await service.history("team", "Plan.md");
      expect(history.map((entry) => entry.sha)).toContain(version);
    }, 30_000);

  for (const [taken, link] of [
    [false, false],
    [true, false],
    [true, true],
  ])
    test(`a page is followed past a merged line that gave its old path to another ${link ? "file, a link" : "page"}${taken ? ", and it the path of a third" : ""}`, async () => {
      const { service, collab, closes, base, a, version } =
        await planWithUnsavedEdit(false);
      await collab.flush("team", []);
      await service.flushCommits("team");
      await pushMerge(base, { side: [addNotes] });
      const tip = await mergedTip(base);
      // Another page is already where the page will be moved to: the line
      // deletes that one first, so the merge shows both paths as changed.
      if (taken)
        await pushSteps(base, [
          (clone) => writeFile(join(clone, "Roadmap.md"), "# Old roadmap\n"),
        ]);
      // A line renames the page, rewrites it, and makes another page at its
      // old path, or puts a link there. Merged in, that shows on the main
      // line as Plan.md changed, or changed in kind, and Roadmap.md made.
      const rewritten = "# Roadmap\n\nEverything here is new.\n";
      const other = "# Plan\n\nA different plan altogether.\n";
      await pushMerge(base, {
        main: (clone) => writeFile(join(clone, "Mid.md"), "# Mid\n"),
        side: [
          ...(taken ? [(clone: string) => rm(join(clone, "Roadmap.md"))] : []),
          (clone) => rename(join(clone, "Plan.md"), join(clone, "Roadmap.md")),
          (clone) => writeFile(join(clone, "Roadmap.md"), rewritten),
          (clone) =>
            link
              ? symlink("Roadmap.md", join(clone, "Plan.md"))
              : writeFile(join(clone, "Plan.md"), other),
        ],
      });
      await service.syncFromBare("team");
      await tick(50);
      expect(a.controls).toContainEqual({ t: "moved", path: "Roadmap.md" });
      // The first line, which has the page as it was, renames it to
      // Strategy.md and is merged again; the merge keeps the rewritten page
      // there, and the other page at Plan.md.
      await pushMerge(base, {
        fork: tip,
        main: (clone) => writeFile(join(clone, "Later.md"), "# Later\n"),
        side: [
          (clone) => writeFile(join(clone, "Ideas.md"), "# Ideas\n"),
          (clone) => rename(join(clone, "Plan.md"), join(clone, "Strategy.md")),
        ],
        resolve: async (clone) => {
          await rename(join(clone, "Roadmap.md"), join(clone, "Strategy.md"));
          await rm(join(clone, "Plan.md"), { force: true });
          if (!link) await writeFile(join(clone, "Plan.md"), other);
        },
      });
      await service.syncFromBare("team");
      await tick(50);
      expect(closes.has("a")).toBe(false);
      expect(a.controls).not.toContainEqual({ t: "removed" });
      expect(a.controls.at(-1)).toEqual({ t: "moved", path: "Strategy.md" });
      expect(a.text()).toContain("Everything here is new.");
      expect(await service.locate("team", "Plan.md", version)).toBe(
        "Strategy.md",
      );
      const history = await service.history("team", "Strategy.md");
      expect(history.map((entry) => entry.sha)).toContain(version);
    }, 30_000);

  test("a page made on a line that is merged twice is the same page after both", async () => {
    const { service, base } = await setup();
    await service.createPage("team", { title: "Plan", markdown: "# Plan\n" });
    await pushMerge(base, { side: [addNotes] });
    await service.syncFromBare("team");
    const read = await service.read("team", "Notes.md", true);
    await pushMerge(base, {
      fork: await mergedTip(base),
      main: (clone) => writeFile(join(clone, "Later.md"), "# Later\n"),
      side: [(clone) => writeFile(join(clone, "Ideas.md"), "# Ideas\n")],
    });
    await service.syncFromBare("team");
    expect(await service.locate("team", "Notes.md", read.version!)).toBe(
      "Notes.md",
    );
    // A write from the read made between the two merges still goes to it.
    await service.writePage(
      "team",
      "Notes.md",
      "# Notes\n\nMore.\n",
      undefined,
      undefined,
      undefined,
      read.version,
    );
    expect(await shared(base, "Notes.md")).toBe("# Notes\n\nMore.\n");
  }, 30_000);

  test("a page a pushed merge commit deleted, then made again, is another page", async () => {
    const { service, base, a, markdown, version } =
      await planWithUnsavedEdit(true);
    // Both lines keep Plan.md; the merge of them removes it, and the next
    // commit makes a new page there from the same text.
    await pushMerge(base, {
      resolve: (clone) => rm(join(clone, "Plan.md")),
      after: (clone) => writeFile(join(clone, "Plan.md"), markdown),
    });
    await service.syncFromBare("team");
    await tick(50);
    expect(await service.locate("team", "Plan.md", version)).toBeNull();
    expect(a.controls).toContainEqual(PAGE_ENDED);
  }, 30_000);

  test("a page a pushed merge commit renamed keeps its editor and unsaved edits", async () => {
    const { service, collab, closes, base, a, version } =
      await planWithUnsavedEdit(false);
    // Both lines keep Plan.md; the merge of them renames it.
    await pushMerge(base, {
      resolve: async (clone) => {
        await git(["mv", "Plan.md", "Roadmap.md"], { cwd: clone });
      },
    });
    await service.syncFromBare("team");
    await tick(50);
    expect(a.controls).toContainEqual({ t: "moved", path: "Roadmap.md" });
    expect(closes.has("a")).toBe(false);
    expect(await service.locate("team", "Plan.md", version)).toBe("Roadmap.md");
    await collab.flush("team", []);
    const work = join(base, "work", "team");
    expect(await readFile(join(work, "Roadmap.md"), "utf8")).toContain(
      "Soon. Launch in March.",
    );
    expect(await lstat(join(work, "Plan.md")).catch(() => null)).toBeNull();
  }, 30_000);

  test("a merge commit that drops a page beside one its other line brought ends the page", async () => {
    const { service, base, markdown, version } =
      await planWithUnsavedEdit(true);
    // The merged-in line started before the page was made, and brings
    // Side.md with the page's text; the merge removes Plan.md. To git that
    // reads as a rename, but Side.md was never the page.
    await pushMerge(base, {
      fork: "origin/main~1",
      side: [(clone) => writeFile(join(clone, "Side.md"), markdown)],
      resolve: (clone) => rm(join(clone, "Plan.md")),
    });
    await service.syncFromBare("team");
    expect(await service.locate("team", "Plan.md", version)).toBeNull();
  }, 30_000);

  test("a merge commit that moves a page and puts a new one at its path ends the page", async () => {
    const { service, collab, base, a, version } =
      await planWithUnsavedEdit(true);
    // Both lines keep Plan.md; the merge moves it and makes a new Plan.md.
    // Which of the two the page became is not clear, so it is neither.
    await pushMerge(base, {
      resolve: async (clone) => {
        await git(["mv", "Plan.md", "Roadmap.md"], { cwd: clone });
        await writeFile(join(clone, "Plan.md"), "# Plan\n\nHire first.\n");
      },
    });
    await service.syncFromBare("team");
    await tick(50);
    expect(await service.locate("team", "Plan.md", version)).toBeNull();
    expect(a.controls).toContainEqual(PAGE_ENDED);
    await collab.flush("team", []);
    const work = join(base, "work", "team");
    expect(await readFile(join(work, "Plan.md"), "utf8")).toBe(
      "# Plan\n\nHire first.\n",
    );
    expect(await readFile(join(work, "Roadmap.md"), "utf8")).not.toContain(
      "Soon.",
    );
  }, 30_000);

  test("a merge commit that keeps a page's name against a rename it merges keeps the editor", async () => {
    const { service, collab, closes, base, a, version } =
      await planWithUnsavedEdit(false);
    // The merged-in line renames the page; the merge puts the name back.
    await pushMerge(base, {
      side: [
        async (clone) => {
          await git(["mv", "Plan.md", "Roadmap.md"], { cwd: clone });
        },
      ],
      resolve: async (clone) => {
        await git(["mv", "Roadmap.md", "Plan.md"], { cwd: clone });
      },
    });
    await service.syncFromBare("team");
    await tick(50);
    expect(closes.has("a")).toBe(false);
    expect(a.controls).not.toContainEqual(PAGE_ENDED);
    expect(await service.locate("team", "Plan.md", version)).toBe("Plan.md");
    await collab.flush("team", []);
    expect(
      await readFile(join(base, "work", "team", "Plan.md"), "utf8"),
    ).toContain("Soon. Launch in March.");
  }, 30_000);

  test("a merge commit that keeps only the page a renaming line put at the old path ends the page", async () => {
    const { service, base, version } = await planWithUnsavedEdit(true);
    // The merged-in line renames the page, then makes another Plan.md.
    // The merge drops the renamed page: the Plan.md left is the other one.
    await pushMerge(base, {
      side: [
        async (clone) => {
          await git(["mv", "Plan.md", "Roadmap.md"], { cwd: clone });
        },
        (clone) => writeFile(join(clone, "Plan.md"), "# Plan\n\nHire first.\n"),
      ],
      resolve: (clone) => rm(join(clone, "Roadmap.md")),
    });
    await service.syncFromBare("team");
    expect(await service.locate("team", "Plan.md", version)).toBeNull();
  }, 30_000);

  test("a merge commit that keeps both names of a page a line renamed ends the page", async () => {
    const { service, base, a, markdown, version } =
      await planWithUnsavedEdit(true);
    // The merged-in line renames the page; the merge keeps Roadmap.md and
    // also puts Plan.md back. Either file may be the page, so neither is.
    await pushMerge(base, {
      side: [
        async (clone) => {
          await git(["mv", "Plan.md", "Roadmap.md"], { cwd: clone });
        },
      ],
      resolve: (clone) => writeFile(join(clone, "Plan.md"), markdown),
    });
    await service.syncFromBare("team");
    await tick(50);
    expect(await service.locate("team", "Plan.md", version)).toBeNull();
    expect(a.controls).toContainEqual(PAGE_ENDED);
  }, 30_000);

  const HIRING = "# Plan\n\nHire first.\n";

  test("a merge commit that swaps a page with the one that took its name keeps each apart", async () => {
    const { service, collab, closes, base, a, markdown, version } =
      await planWithUnsavedEdit(false);
    // The merged-in line renames the page and makes another Plan.md. The
    // merge puts the page back at Plan.md and the other at Roadmap.md.
    await pushMerge(base, {
      side: [
        async (clone) => {
          await git(["mv", "Plan.md", "Roadmap.md"], { cwd: clone });
        },
        (clone) => writeFile(join(clone, "Plan.md"), HIRING),
      ],
      resolve: async (clone) => {
        await writeFile(join(clone, "Plan.md"), markdown);
        await writeFile(join(clone, "Roadmap.md"), HIRING);
      },
    });
    await service.syncFromBare("team");
    await tick(50);
    expect(closes.has("a")).toBe(false);
    expect(a.controls).not.toContainEqual({ t: "moved", path: "Roadmap.md" });
    expect(await service.locate("team", "Plan.md", version)).toBe("Plan.md");
    await collab.flush("team", []);
    const work = join(base, "work", "team");
    expect(await readFile(join(work, "Plan.md"), "utf8")).toContain(
      "Soon. Launch in March.",
    );
    expect(await readFile(join(work, "Roadmap.md"), "utf8")).toBe(HIRING);
  }, 30_000);

  test("a page one merged line renamed and the other replaced is ended by the merge", async () => {
    const { service, collab, base, a, version } =
      await planWithUnsavedEdit(true);
    // The first line renames the page. The other deletes it, then makes
    // another Plan.md. Git merges that as the other page's text under the
    // new name: what is at Roadmap.md is not the page.
    await pushMerge(base, {
      main: async (clone) => {
        await git(["mv", "Plan.md", "Roadmap.md"], { cwd: clone });
      },
      side: [
        (clone) => rm(join(clone, "Plan.md")),
        (clone) => writeFile(join(clone, "Plan.md"), HIRING),
      ],
    });
    await service.syncFromBare("team");
    await tick(50);
    const work = join(base, "work", "team");
    expect(await readFile(join(work, "Roadmap.md"), "utf8")).toBe(HIRING);
    expect(await service.locate("team", "Plan.md", version)).toBeNull();
    // Nothing is at Plan.md now, so the page reads as removed, not moved.
    expect(a.controls).toContainEqual({ t: "removed" });
    expect(a.controls).not.toContainEqual({ t: "moved", path: "Roadmap.md" });
    await collab.flush("team", []);
    expect(await readFile(join(work, "Roadmap.md"), "utf8")).toBe(HIRING);
  }, 30_000);

  test("a merge of three lines follows the page on each of them", async () => {
    const { service, collab, base, a, version } =
      await planWithUnsavedEdit(false);
    // The second line adds a page. The third renames Plan.md, then makes
    // another Plan.md: the merge holds both, and the page is Roadmap.md.
    await pushMerge(base, {
      more: [
        [
          async (clone) => {
            await git(["mv", "Plan.md", "Roadmap.md"], { cwd: clone });
          },
          (clone) => writeFile(join(clone, "Plan.md"), HIRING),
        ],
      ],
    });
    await service.syncFromBare("team");
    await tick(50);
    expect(a.controls).toContainEqual({ t: "moved", path: "Roadmap.md" });
    expect(await service.locate("team", "Plan.md", version)).toBe("Roadmap.md");
    await collab.flush("team", []);
    const work = join(base, "work", "team");
    expect(await readFile(join(work, "Plan.md"), "utf8")).toBe(HIRING);
    expect(await readFile(join(work, "Roadmap.md"), "utf8")).toContain(
      "Soon. Launch in March.",
    );
  }, 30_000);

  /** Push as someone who worked from `behind` commits ago, then pulled:
   *  a merge whose first line is theirs and whose other is this space's. */
  async function pushPulled(
    base: string,
    behind: number,
    work: (clone: string) => Promise<void>,
  ) {
    const clone = await mkdtemp(join(base, "clone-pull-"));
    await git(["clone", "-q", join(base, "repos", "team.git"), clone]);
    const env = {
      GIT_AUTHOR_NAME: "S",
      GIT_AUTHOR_EMAIL: "s@example.test",
      GIT_COMMITTER_NAME: "S",
      GIT_COMMITTER_EMAIL: "s@example.test",
    };
    await git(["checkout", "-q", "-b", "mine", `origin/main~${behind}`], {
      cwd: clone,
    });
    await work(clone);
    await git(["add", "-A"], { cwd: clone });
    await git(["commit", "-qm", "Mine"], { cwd: clone, env });
    await git(["merge", "-q", "--no-ff", "--no-edit", "origin/main"], {
      cwd: clone,
      env,
    });
    await git(["push", "-q", "origin", "mine:main"], { cwd: clone });
  }

  test("a page made after someone's last pull is still there once they pull and push", async () => {
    const { service, collab, closes, base, a, version } =
      await planWithUnsavedEdit(true);
    // They last pulled before Plan.md was made.
    await pushPulled(base, 1, (clone) =>
      writeFile(join(clone, "Theirs.md"), "# Theirs\n"),
    );
    await service.syncFromBare("team");
    await tick(50);
    expect(closes.has("a")).toBe(false);
    expect(a.controls).not.toContainEqual(PAGE_ENDED);
    expect(await service.locate("team", "Plan.md", version)).toBe("Plan.md");
    await collab.flush("team", []);
    expect(
      await readFile(join(base, "work", "team", "Plan.md"), "utf8"),
    ).toContain("Soon. Launch in March.");
  }, 30_000);

  test("a page renamed here after someone's last pull keeps its editor when they edit it and push", async () => {
    const { service, collab, closes, base, a, version } =
      await planWithUnsavedEdit(false);
    await collab.flush("team", []);
    await service.flushCommits("team");
    await service.move("team", "Plan.md", "Roadmap.md");
    await tick(50);
    // They last pulled before the rename, and add a line to Plan.md.
    await pushPulled(base, 1, async (clone) => {
      const file = join(clone, "Plan.md");
      await writeFile(file, `${await readFile(file, "utf8")}\nBudget next.\n`);
    });
    await service.syncFromBare("team");
    await tick(50);
    expect(closes.has("a")).toBe(false);
    expect(a.controls).not.toContainEqual(PAGE_ENDED);
    expect(a.text()).toContain("Budget next.");
    expect(await service.locate("team", "Plan.md", version)).toBe("Roadmap.md");
  }, 30_000);

  test("a page renamed here keeps its editor when a push from before the rename is merged in", async () => {
    const { service, collab, closes, base, a, version } =
      await planWithUnsavedEdit(false);
    await collab.flush("team", []);
    await service.flushCommits("team");
    // The push lands first; the rename is made before Docs has seen it,
    // so taking it is a merge of the rename with an edit to the old name.
    await pushFromOutside(base, async (clone) => {
      const file = join(clone, "Plan.md");
      await writeFile(file, `${await readFile(file, "utf8")}\nBudget next.\n`);
    });
    await service.move("team", "Plan.md", "Roadmap.md");
    await service.syncFromBare("team");
    await tick(50);
    expect(closes.has("a")).toBe(false);
    expect(a.controls).not.toContainEqual(PAGE_ENDED);
    expect(a.controls).not.toContainEqual({ t: "removed" });
    expect(a.controls).toContainEqual({ t: "moved", path: "Roadmap.md" });
    expect(await service.locate("team", "Plan.md", version)).toBe("Roadmap.md");
    // The pushed line reached the editor, so its next save adds to it.
    expect(a.text()).toContain("Budget next.");
    const paragraph = a.doc.getXmlFragment("default").get(1) as Y.XmlElement;
    (paragraph.get(0) as Y.XmlText).insert(0, "Now. ");
    await collab.flush("team", []);
    const work = join(base, "work", "team");
    expect(await readFile(join(work, "Roadmap.md"), "utf8")).toBe(
      "# Plan\n\nNow. Soon. Launch in March.\n\nBudget next.\n",
    );
    expect(await lstat(join(work, "Plan.md")).catch(() => null)).toBeNull();
  }, 30_000);

  test("a page an earlier merge renamed keeps its editor when someone from before it edits, pulls and pushes", async () => {
    const { service, collab, closes, base, a, version } =
      await planWithUnsavedEdit(false);
    // A merged line renames the page.
    await pushMerge(base, {
      side: [
        async (clone) => {
          await git(["mv", "Plan.md", "Roadmap.md"], { cwd: clone });
        },
      ],
    });
    await service.syncFromBare("team");
    await tick(50);
    expect(a.controls).toContainEqual({ t: "moved", path: "Roadmap.md" });
    // Someone who last pulled before that merge retitles Plan.md, pulls
    // and pushes: git carries their change to Roadmap.md.
    await pushPulled(base, 2, async (clone) => {
      const file = join(clone, "Plan.md");
      const text = await readFile(file, "utf8");
      await writeFile(file, text.replace("# Plan", "# Plan for Q2"));
    });
    await service.syncFromBare("team");
    await tick(50);
    expect(closes.has("a")).toBe(false);
    expect(a.controls).not.toContainEqual(PAGE_ENDED);
    expect(a.text()).toContain("Plan for Q2");
    expect(await service.locate("team", "Plan.md", version)).toBe("Roadmap.md");
    // The edit the editor had not saved is still its own, on that page.
    await collab.flush("team", []);
    expect(
      await readFile(join(base, "work", "team", "Roadmap.md"), "utf8"),
    ).toBe("# Plan for Q2\n\nSoon. Launch in March.\n");
  }, 30_000);

  test("a write from a read of a page that moved since is refused, and says where it went", async () => {
    const { service, base } = await setup();
    await service.createPage("team", { title: "Plan", markdown: "One.\n" });
    const read = await service.read("team", "Plan.md", true);
    await service.move("team", "Plan.md", "Roadmap.md");
    const write = service.writePage(
      "team",
      "Plan.md",
      "One, edited.\n",
      undefined,
      undefined,
      read.markdown,
      read.version,
    );
    await expect(write).rejects.toThrow("moved to Roadmap.md");
    const work = join(base, "work", "team");
    expect(await lstat(join(work, "Plan.md")).catch(() => null)).toBeNull();
    expect(await readFile(join(work, "Roadmap.md"), "utf8")).toBe("One.\n");
  }, 30_000);

  test("a write from a read of a page that was deleted since is refused", async () => {
    const { service, base } = await setup();
    await service.createPage("team", { title: "Plan", markdown: "One.\n" });
    const read = await service.read("team", "Plan.md", true);
    await service.remove("team", "Plan.md");
    const write = service.writePage(
      "team",
      "Plan.md",
      "One, edited.\n",
      undefined,
      undefined,
      read.markdown,
      read.version,
    );
    await expect(write).rejects.toThrow("moved, deleted or replaced");
    expect(
      await lstat(join(base, "work", "team", "Plan.md")).catch(() => null),
    ).toBeNull();
  }, 30_000);

  test("a write from a read of a page never lands on another page that took its path", async () => {
    const { service, base } = await setup();
    await service.createPage("team", { title: "Plan", markdown: "One.\n" });
    const read = await service.read("team", "Plan.md", true);
    await service.move("team", "Plan.md", "Roadmap.md");
    // Another page, started from the same text.
    await service.createPage("team", { title: "Plan", markdown: "One.\n" });
    const write = service.writePage(
      "team",
      "Plan.md",
      "One, edited.\n",
      undefined,
      undefined,
      read.markdown,
      read.version,
    );
    await expect(write).rejects.toThrow("moved to Roadmap.md");
    expect(await readFile(join(base, "work", "team", "Plan.md"), "utf8")).toBe(
      "One.\n",
    );
  }, 30_000);

  /** What the shared repository holds at `path` on main. */
  const shared = async (base: string, path: string) =>
    (
      await git([
        "--git-dir",
        join(base, "repos", "team.git"),
        "show",
        `main:${path}`,
      ])
    ).stdout;

  test("a write from a read is checked against a push Docs has not taken yet", async () => {
    const { service, base } = await setup();
    const template = "# Plan\n\nGoals.\n";
    await service.createPage("team", { title: "Plan", markdown: template });
    const read = await service.read("team", "Plan.md", true);
    // Pushed, not synced: the page is deleted, and another made from the
    // same text. Across the push nothing changed, so a merge would apply
    // the write to the other page.
    await pushSteps(base, [
      (clone) => rm(join(clone, "Plan.md")),
      (clone) => writeFile(join(clone, "Plan.md"), template),
    ]);
    const write = service.writePage(
      "team",
      "Plan.md",
      "# Plan\n\nGoals, by agent.\n",
      undefined,
      undefined,
      undefined,
      read.version,
    );
    await expect(write).rejects.toThrow("moved, deleted or replaced");
    expect(await readFile(join(base, "work", "team", "Plan.md"), "utf8")).toBe(
      template,
    );
    expect(await shared(base, "Plan.md")).toBe(template);
  }, 30_000);

  /** Run each of `pushes` in turn once a write made from a read has taken
   *  what was pushed so far, and before it is offered to the shared
   *  repository: one per try (each try reads the text it was made from). */
  function beforePublishing(
    service: DocsService,
    pushes: (() => Promise<void>)[],
  ) {
    const textAt = service["textAt"].bind(service);
    let next = 0;
    service["textAt"] = async (space, commit, path) => {
      await pushes[next++]?.();
      return textAt(space, commit, path);
    };
    return () => next;
  }

  const TEMPLATE = "# Plan\n\nGoals.\n";
  const BY_AGENT = "# Plan\n\nGoals, by agent.\n";
  const replacePlan = (base: string) =>
    pushSteps(base, [
      (clone) => rm(join(clone, "Plan.md")),
      (clone) => writeFile(join(clone, "Plan.md"), TEMPLATE),
    ]);
  const addOther = (base: string) =>
    pushSteps(base, [
      (clone) => writeFile(join(clone, "Other.md"), "# Other\n"),
    ]);

  /** A page, read by a writer that will send `BY_AGENT` back. */
  async function readPlan() {
    const made = await setup();
    await made.service.createPage("team", {
      title: "Plan",
      markdown: TEMPLATE,
    });
    const read = await made.service.read("team", "Plan.md", true);
    const write = () =>
      made.service.writePage(
        "team",
        "Plan.md",
        BY_AGENT,
        undefined,
        undefined,
        undefined,
        read.version,
      );
    return { ...made, write };
  }

  test("a write from a read is refused when a push replaces the page before it is published", async () => {
    const { service, base, write } = await readPlan();
    // The push lands after the write was checked and before it is offered.
    const pushed = beforePublishing(service, [() => replacePlan(base)]);
    await expect(write()).rejects.toThrow("moved, deleted or replaced");
    expect(pushed()).toBe(1);
    expect(await readFile(join(base, "work", "team", "Plan.md"), "utf8")).toBe(
      TEMPLATE,
    );
    expect(await shared(base, "Plan.md")).toBe(TEMPLATE);
  }, 30_000);

  test("a write from a read goes through when a push that leaves the page alone gets in first", async () => {
    const { service, base, write } = await readPlan();
    beforePublishing(service, [() => addOther(base)]);
    const page = await write();
    expect(page.markdown).toBe(BY_AGENT);
    expect(await shared(base, "Plan.md")).toBe(BY_AGENT);
    expect(await shared(base, "Other.md")).toBe("# Other\n");
  }, 30_000);

  test("a write from a read is checked again against every push that beats it", async () => {
    const { service, base, write } = await readPlan();
    // One push beats the write and leaves the page alone. A second beats
    // the next try: it deletes the page and makes another from its text.
    const pushed = beforePublishing(service, [
      () => addOther(base),
      () => replacePlan(base),
    ]);
    await expect(write()).rejects.toThrow("moved, deleted or replaced");
    expect(pushed()).toBe(2);
    expect(await shared(base, "Plan.md")).toBe(TEMPLATE);
    expect(await shared(base, "Other.md")).toBe("# Other\n");
    expect(await readFile(join(base, "work", "team", "Plan.md"), "utf8")).toBe(
      TEMPLATE,
    );
  }, 30_000);

  test("a write from a read that fails part way leaves nothing for a later sync to publish", async () => {
    const { service, base, write } = await readPlan();
    const work = join(base, "work", "team");
    const head = async () =>
      (await git(["rev-parse", "HEAD"], { cwd: work })).stdout.trim();
    const before = await head();
    // A push beats the write, and taking it fails (a locked index, say).
    beforePublishing(service, [() => addOther(base)]);
    const mergeRemote = service["mergeRemote"].bind(service);
    let merges = 0;
    service["mergeRemote"] = async (space) => {
      if (++merges === 2) throw new Error("index.lock");
      return mergeRemote(space);
    };
    await expect(write()).rejects.toThrow("index.lock");
    // The checkout is as it was: the write is on no branch.
    expect(await head()).toBe(before);
    expect(await readFile(join(work, "Plan.md"), "utf8")).toBe(TEMPLATE);
    // The page is then replaced, and an ordinary sync runs.
    await replacePlan(base);
    await service.syncFromBare("team");
    expect(await shared(base, "Plan.md")).toBe(TEMPLATE);
    expect(await readFile(join(work, "Plan.md"), "utf8")).toBe(TEMPLATE);
  }, 30_000);

  test("a write from a read fails when a push that beats it changed the same lines", async () => {
    const { service, base } = await setup();
    await service.createPage("team", {
      title: "Plan",
      markdown: "# Plan\n\nLaunch in March.\n",
    });
    const read = await service.read("team", "Plan.md", true);
    beforePublishing(service, [
      () =>
        pushSteps(base, [
          (clone) =>
            writeFile(join(clone, "Plan.md"), "# Plan\n\nLaunch in May.\n"),
        ]),
    ]);
    const write = service.writePage(
      "team",
      "Plan.md",
      "# Plan\n\nLaunch in April.\n",
      undefined,
      undefined,
      undefined,
      read.version,
    );
    await expect(write).rejects.toThrow("changed where you edited it");
    expect(await shared(base, "Plan.md")).toBe("# Plan\n\nLaunch in May.\n");
    expect(await readFile(join(base, "work", "team", "Plan.md"), "utf8")).toBe(
      "# Plan\n\nLaunch in May.\n",
    );
  }, 30_000);

  test("a write the shared repository took reaches the checkout before anything else is saved, even when installing it failed", async () => {
    const { service, collab, clients, base } = await setup();
    await service.createPage("team", {
      title: "Plan",
      markdown: "# Plan\n\nLaunch in March.\n\nBudget next.\n",
    });
    const a = new FakeClient("a", collab);
    clients.set("a", a);
    await collab.open("a", "team", "Plan.md", { name: "Ada" });
    a.hello();
    const read = await service.read("team", "Plan.md", true);
    // The checkout's index is locked: the write is pushed, and neither
    // installing it nor taking it by a merge works for now.
    let locked = true;
    const openStage = service["openStage"].bind(service);
    service["openStage"] = async (space) => {
      const stage = await openStage(space);
      const install = stage.install;
      stage.install = async () => {
        if (locked) throw new Error("index.lock");
        await install();
      };
      return stage;
    };
    const takeRemote = service["takeRemote"].bind(service);
    let taking = 0;
    service["takeRemote"] = async (space) => {
      // The first is the write's own, made before it is pushed.
      if (locked && ++taking > 1) throw new Error("index.lock");
      return takeRemote(space);
    };
    const page = await service.writePage(
      "team",
      "Plan.md",
      "# Plan\n\nLaunch in April.\n\nBudget next.\n",
      undefined,
      undefined,
      undefined,
      read.version,
    );
    // Published, and answered as such.
    expect(page.markdown).toContain("Launch in April.");
    expect(await shared(base, "Plan.md")).toContain("Launch in April.");
    // Ada has not heard of it: the lock is still held.
    expect(a.text()).toContain("Launch in March.");
    locked = false;
    // She changes another line and saves, before any sync.
    const last = a.doc.getXmlFragment("default").get(2) as Y.XmlElement;
    (last.get(0) as Y.XmlText).insert(0, "Then: ");
    await collab.flush("team", []);
    await service.flushCommits("team");
    // Her editor got the write first, and her save was made on top of it.
    expect(a.text()).toContain("Launch in April.");
    expect(await shared(base, "Plan.md")).toBe(
      "# Plan\n\nLaunch in April.\n\nThen: Budget next.\n",
    );
  }, 30_000);

  test("a checkout takes what was pushed while Docs was down before its first save", async () => {
    const { service, base } = await setup();
    await service.createPage("team", {
      title: "Plan",
      markdown: "# Plan\n\nLaunch in March.\n\nBudget next.\n",
    });
    await service.close();
    // Pushed while nothing is running: the checkout does not have it.
    await pushSteps(base, [
      (clone) =>
        writeFile(
          join(clone, "Plan.md"),
          "# Plan\n\nLaunch in April.\n\nBudget next.\n",
        ),
    ]);
    const again = new DocsService({ base });
    // A save made from what the checkout held, on the same line. Merged
    // after the fact, the checkout's side would win and April be undone.
    await again.savePage(
      "team",
      () => "Plan.md",
      "# Plan\n\nLaunch in March, we hope.\n\nBudget next.\n",
      [],
      "# Plan\n\nLaunch in March.\n\nBudget next.\n",
    );
    await again.flushCommits("team");
    const saved = await shared(base, "Plan.md");
    expect(saved).toContain("Launch in April.");
    expect(saved).toContain("Launch in March, we hope.");
    await again.close();
  }, 30_000);

  test("a page moved in from another space is there before anything else is made, even when installing it failed", async () => {
    const { service, base } = await setup();
    const plan = await service.createPage("user-ada", {
      title: "Plan",
      markdown: "Ada's plan.\n",
    });
    // The Team checkout's index is locked while the move is published.
    let locked = true;
    const openStage = service["openStage"].bind(service);
    service["openStage"] = async (space) => {
      const stage = await openStage(space);
      const install = stage.install;
      stage.install = async () => {
        if (locked) throw new Error("index.lock");
        await install();
      };
      return stage;
    };
    const moved = await service.moveToSpace(
      "user-ada",
      plan.path,
      "team",
      null,
    );
    expect(moved).toBe("Plan.md");
    expect(await shared(base, "Plan.md")).toBe("Ada's plan.\n");
    locked = false;
    // The path is taken: a new page of that title gets another name.
    const made = await service.createPage("team", {
      title: "Plan",
      markdown: "Another plan.\n",
    });
    expect(made.path).toBe("Plan 2.md");
    expect(await shared(base, "Plan.md")).toBe("Ada's plan.\n");
    expect(await readFile(join(base, "work", "team", "Plan.md"), "utf8")).toBe(
      "Ada's plan.\n",
    );
  }, 30_000);

  test("a save the checkout could not take is tried again, and its room stays until it is written", async () => {
    const { service, collab, clients, base } = await setup();
    await service.createPage("team", {
      title: "Plan",
      markdown: "# Plan\n\nLaunch in March.\n",
    });
    const a = new FakeClient("a", collab);
    clients.set("a", a);
    await collab.open("a", "team", "Plan.md", { name: "Ada" });
    a.hello();
    // The checkout owes a catch-up it cannot make yet: nothing is saved.
    let locked = true;
    const takeRemote = service["takeRemote"].bind(service);
    service["takeRemote"] = async (space) => {
      if (locked) throw new Error("index.lock");
      return takeRemote(space);
    };
    service["state"]("team").owed = true;
    const paragraph = a.doc.getXmlFragment("default").get(1) as Y.XmlElement;
    (paragraph.get(0) as Y.XmlText).insert(0, "Soon. ");
    // Ada closes the tab; the save made then fails too.
    collab.close("a");
    await [...collab["rooms"].values()][0].saving;
    const file = join(base, "work", "team", "Plan.md");
    expect(await readFile(file, "utf8")).not.toContain("Soon.");
    // Its grace period runs out with the edit still unsaved.
    expireRooms(collab);
    await tick(50);
    expect(collab["rooms"].size).toBe(1);
    // The lock clears; the next try writes the edit, and the room goes.
    locked = false;
    await until(async () => (await readFile(file, "utf8")).includes("Soon."));
    expect(await readFile(file, "utf8")).toBe(
      "# Plan\n\nSoon. Launch in March.\n",
    );
    await until(() => collab["rooms"].size === 0);
    expect(collab["rooms"].size).toBe(0);
    // The edit is still Ada's in the page's history.
    await service.flushCommits("team");
    const log = await git(["log", "-1", "--format=%an: %s", "--", "Plan.md"], {
      cwd: join(base, "work", "team"),
    });
    expect(log.stdout.trim()).toBe("Ada: Edit Plan");
  }, 30_000);

  /** A page with two versions: what the history dialog has open. */
  async function planWithHistory() {
    const made = await setup();
    const { service } = made;
    await service.createPage("team", { title: "Plan", markdown: "First.\n" });
    await service.writePage("team", "Plan.md", "Second.\n");
    const [current, first] = await service.history("team", "Plan.md");
    return { ...made, current: current.sha, first: first.sha };
  }

  test("a restore makes an earlier version the page's text again", async () => {
    const { service, base, current, first } = await planWithHistory();
    const page = await service.restoreVersion(
      "team",
      "Plan.md",
      first,
      current,
      { name: "Bo" },
    );
    expect(page.markdown).toBe("First.\n");
    expect(await shared(base, "Plan.md")).toBe("First.\n");
    const log = await git(["log", "-1", "--format=%an: %s"], {
      cwd: join(base, "work", "team"),
    });
    expect(log.stdout.trim()).toBe("Bo: Restore an earlier version of Plan");
  }, 30_000);

  test("a restore keeps what an open editor had typed in the page's history", async () => {
    const { service, collab, clients, base, current, first } =
      await planWithHistory();
    const a = new FakeClient("a", collab);
    clients.set("a", a);
    await collab.open("a", "team", "Plan.md", { name: "Ada" });
    a.hello();
    const words = (a.doc.getXmlFragment("default").get(0) as Y.XmlElement).get(
      0,
    ) as Y.XmlText;
    words.insert(0, "Unsaved. ");
    await service.restoreVersion("team", "Plan.md", first, current, {
      name: "Bo",
    });
    expect(await shared(base, "Plan.md")).toBe("First.\n");
    const log = await git(["log", "-2", "--format=%an: %s"], {
      cwd: join(base, "work", "team"),
    });
    expect(log.stdout.trim().split("\n")).toEqual([
      "Bo: Restore an earlier version of Plan",
      "Ada: Edit Plan",
    ]);
    await tick(50);
    expect(a.text()).toContain("First.");
  }, 30_000);

  test("a page's history and restore leave out the page its path held before", async () => {
    const { service, base, current, first } = await planWithHistory();
    // One push moves and rewrites the page, and puts another at its path.
    await pushFromOutside(base, moveRewriteReplace);
    await service.syncFromBare("team");
    const april = "# Plan\n\nRun an April pilot.\n";
    const history = await service.history("team", "Plan.md");
    // Only the new page's one version, though git's history of the path
    // runs on into the old page's.
    expect(history.map((entry) => entry.message)).toEqual(["From outside"]);
    const log = await git(["log", "--follow", "--format=%H", "--", "Plan.md"], {
      cwd: join(base, "work", "team"),
    });
    expect(log.stdout).toContain(first);
    // The old page's versions are not this page's to show or restore.
    for (const old of [first, current]) {
      await expect(service.version("team", "Plan.md", old)).rejects.toThrow(
        "Version not found.",
      );
      await expect(
        service.restoreVersion("team", "Plan.md", old, history[0].sha),
      ).rejects.toThrow("Version not found.");
    }
    expect(await shared(base, "Plan.md")).toBe(april);
    expect(await service.version("team", "Plan.md", history[0].sha)).toBe(
      april,
    );
  }, 30_000);

  test("a page that is nothing but a link the move rewrites keeps its versions", async () => {
    const { service, base } = await setup();
    // Renaming the page rewrites its one line, the link to its subpage.
    const { version } = await service.createPage("team", {
      title: "Plan",
      markdown: "[Q1](Plan/Q1.md)\n",
    });
    await service.createPage("team", { parent: "Plan.md", title: "Q1" });
    expect(await service.move("team", "Plan.md", "Roadmap.md")).toBe(
      "Roadmap.md",
    );
    expect(await shared(base, "Roadmap.md")).toBe("[Q1](Roadmap/Q1.md)\n");
    expect(await service.locate("team", "Plan.md", version!)).toBe(
      "Roadmap.md",
    );
    const history = await service.history("team", "Roadmap.md");
    expect(history.map((entry) => entry.sha)).toContain(version!);
    expect(await service.version("team", "Roadmap.md", version!)).toBe(
      "[Q1](Plan/Q1.md)\n",
    );
    // The move is a commit of its own, with every file as it was.
    expect(await lastCommits(base, 2)).toEqual([
      "Open Session: Update links to Roadmap",
      "Open Session: Rename Plan to Roadmap",
    ]);
  }, 30_000);

  test("a page that is nothing but a link a folder move rewrites keeps its versions", async () => {
    const { service, base } = await setup();
    await service.createFolder("team", "Notes");
    const { version } = await service.createPage("team", {
      folder: "Notes",
      title: "Start",
      markdown: "[Welcome](../Welcome.md)\n",
    });
    await service.createFolder("team", "Archive");
    expect(await service.moveFolder("team", "Notes", "Archive/Notes")).toBe(
      "Archive/Notes",
    );
    expect(await shared(base, "Archive/Notes/Start.md")).toBe(
      "[Welcome](../../Welcome.md)\n",
    );
    expect(await service.locate("team", "Notes/Start.md", version!)).toBe(
      "Archive/Notes/Start.md",
    );
    const history = await service.history("team", "Archive/Notes/Start.md");
    expect(history.map((entry) => entry.sha)).toContain(version!);
  }, 30_000);

  test("a page put back from the trash keeps its versions from before", async () => {
    const { service, base, current, first } = await planWithHistory();
    await service.remove("team", "Plan.md");
    await service.restoreFromTrash("team", "Plan.md");
    const history = await service.history("team", "Plan.md");
    // Made, edited, trashed, put back.
    expect(history).toHaveLength(4);
    expect(history.map((entry) => entry.sha)).toContain(first);
    expect(await service.version("team", "Plan.md", first)).toBe("First.\n");
    expect(await service.version("team", "Plan.md", current)).toBe("Second.\n");
    await service.restoreVersion("team", "Plan.md", first, history[0].sha);
    expect(await shared(base, "Plan.md")).toBe("First.\n");
  }, 30_000);

  test("a page put back from the trash keeps its versions across a merge of older work", async () => {
    const { service, base, current, first } = await planWithHistory();
    await service.remove("team", "Plan.md");
    await service.restoreFromTrash("team", "Plan.md");
    // A line that parted before the page went to the trash, and only
    // adds a page of its own, is merged in.
    await pushMerge(base, {
      fork: current,
      side: [(clone) => writeFile(join(clone, "Notes.md"), "# Notes\n")],
    });
    await service.syncFromBare("team");
    const history = await service.history("team", "Plan.md");
    expect(history.map((entry) => entry.sha)).toContain(first);
    expect(await service.version("team", "Plan.md", first)).toBe("First.\n");
    await service.restoreVersion("team", "Plan.md", first, history[0].sha);
    expect(await shared(base, "Plan.md")).toBe("First.\n");
  }, 30_000);

  test("a page a merge itself moved to the trash keeps its versions once put back", async () => {
    const { service, collab, clients, base, current, first } =
      await planWithHistory();
    const a = new FakeClient("a", collab);
    clients.set("a", a);
    await collab.open("a", "team", "Plan.md", { name: "Ada" });
    a.hello();
    const read = await service.read("team", "Plan.md", true);
    // Both lines keep Plan.md; the merge of them moves it to the trash.
    await pushMerge(base, {
      resolve: async (clone) => {
        await mkdir(join(clone, ".trash"), { recursive: true });
        await rename(join(clone, "Plan.md"), join(clone, ".trash", "Plan.md"));
      },
    });
    await service.syncFromBare("team");
    await tick(50);
    // The page ended there for whoever had it open or had read it.
    expect(a.controls).toContainEqual({ t: "removed" });
    expect(await service.locate("team", "Plan.md", current)).toBeNull();
    await service.restoreFromTrash("team", "Plan.md");
    expect(await service.locate("team", "Plan.md", current)).toBeNull();
    await expect(
      service.writePage(
        "team",
        "Plan.md",
        "Third.\n",
        undefined,
        undefined,
        undefined,
        read.version,
      ),
    ).rejects.toThrow("moved, deleted or replaced");
    // Its versions from before are still its own.
    const history = await service.history("team", "Plan.md");
    expect(history.map((entry) => entry.sha)).toContain(first);
    expect(await service.version("team", "Plan.md", first)).toBe("First.\n");
    await service.restoreVersion("team", "Plan.md", first, history[0].sha);
    expect(await shared(base, "Plan.md")).toBe("First.\n");
  }, 30_000);

  test("a page made where another went to the trash has none of its versions", async () => {
    const { service, first } = await planWithHistory();
    await service.remove("team", "Plan.md");
    await service.createPage("team", { title: "Plan", markdown: "New.\n" });
    const history = await service.history("team", "Plan.md");
    expect(history.map((entry) => entry.message)).toEqual(["Create Plan"]);
    await expect(service.version("team", "Plan.md", first)).rejects.toThrow(
      "Version not found.",
    );
    // The trashed page comes back beside it, with its own versions.
    const back = await service.restoreFromTrash("team", "Plan.md");
    expect(back).not.toBe("Plan.md");
    expect(await service.version("team", back, first)).toBe("First.\n");
    expect(
      (await service.history("team", "Plan.md")).map((entry) => entry.message),
    ).toEqual(["Create Plan"]);
  }, 30_000);

  test("a long history is a page's own from end to end", async () => {
    const { service } = await setup();
    await service.createPage("team", { title: "Plan", markdown: "0\n" });
    for (let i = 1; i <= 6; i++)
      await service.writePage("team", "Plan.md", `${i}\n`);
    await service.move("team", "Plan.md", "Roadmap.md");
    await service.writePage("team", "Roadmap.md", "7\n");
    const history = await service.history("team", "Roadmap.md");
    expect(history).toHaveLength(9);
    // A version from before the rename is still this page's.
    expect(await service.version("team", "Roadmap.md", history[8].sha)).toBe(
      "0\n",
    );
  }, 30_000);

  test("a restore is not written into a page that took the path", async () => {
    const { service, base, current, first } = await planWithHistory();
    // The page the dialog shows moves, and another is made at its path.
    await service.move("team", "Plan.md", "Roadmap.md");
    await service.createPage("team", { title: "Plan", markdown: "New.\n" });
    await expect(
      service.restoreVersion("team", "Plan.md", first, current),
    ).rejects.toThrow("moved to Roadmap.md");
    expect(await shared(base, "Plan.md")).toBe("New.\n");
    expect(await shared(base, "Roadmap.md")).toBe("Second.\n");
  }, 30_000);

  test("a restore does not bring back a page that was deleted", async () => {
    const { service, current, first } = await planWithHistory();
    await service.remove("team", "Plan.md");
    await expect(
      service.restoreVersion("team", "Plan.md", first, current),
    ).rejects.toThrow("moved, deleted or replaced");
    expect(await service.readSource("team", "Plan.md")).toBeNull();
  }, 30_000);

  /** The authors and subjects of the checkout's latest commits. */
  const lastCommits = async (base: string, count: number) =>
    (
      await git(["log", `-${count}`, "--format=%an: %s"], {
        cwd: join(base, "work", "team"),
      })
    ).stdout
      .trim()
      .split("\n");

  test("a commit whose push failed does not lend its author to the next save", async () => {
    const { service, base } = await setup();
    await service.createPage("team", { title: "Plan", markdown: "One.\n" });
    const lock = join(base, "repos", "team.git", "refs", "heads", "main.lock");
    // Ada's save is committed while the shared repository cannot be
    // pushed to: the commit is hers, and only its push is left to retry.
    await service.savePage("team", () => "Plan.md", "Two.\n", [
      { name: "Ada" },
    ]);
    await writeFile(lock, "");
    await service.flushCommits("team").catch(() => {});
    await rm(lock);
    // Bo saves before that retry runs.
    await service.savePage("team", () => "Plan.md", "Three.\n", [
      { name: "Bo" },
    ]);
    await service.flushCommits("team");
    const log = await git(["log", "-2", "--format=%an: %s%n%b"], {
      cwd: join(base, "work", "team"),
    });
    expect(log.stdout.split("\n").filter(Boolean)).toEqual([
      "Bo: Edit Plan",
      "Ada: Edit Plan",
    ]);
    expect(await shared(base, "Plan.md")).toBe("Three.\n");
  }, 30_000);

  test("a move whose push failed does not lend its author to the next save", async () => {
    const { service, base } = await setup();
    await service.createPage("team", { title: "Plan", markdown: "One.\n" });
    const lock = join(base, "repos", "team.git", "refs", "heads", "main.lock");
    await writeFile(lock, "");
    await service.move("team", "Plan.md", "Roadmap.md", { name: "Mo" });
    await rm(lock);
    await service.savePage("team", () => "Roadmap.md", "Two.\n", [
      { name: "Bo" },
    ]);
    await service.flushCommits("team");
    const log = await git(["log", "-1", "--format=%an: %s%n%b"], {
      cwd: join(base, "work", "team"),
    });
    expect(log.stdout.split("\n").filter(Boolean)).toEqual([
      "Bo: Edit Roadmap",
    ]);
  }, 30_000);

  test("a rename does not take an open editor's unsaved edit into its own commit", async () => {
    const { service, base } = await planWithUnsavedEdit(false);
    // Ada has typed and not saved. Bo renames the page: the fence saves
    // her text, and it is committed as hers before the rename is made.
    await service.move("team", "Plan.md", "Roadmap.md", { name: "Bo" });
    const [rename, edit] = await lastCommits(base, 2);
    expect(edit).toBe("Ada: Edit Plan");
    expect(rename.startsWith("Bo: ")).toBe(true);
    // The rename's commit holds the rename only.
    const shown = await git(["show", "-M", "--name-status", "--format="], {
      cwd: join(base, "work", "team"),
    });
    expect(shown.stdout.trim()).toBe("R100\tPlan.md\tRoadmap.md");
  }, 30_000);

  test("a delete does not take an open editor's unsaved edit into its own commit", async () => {
    const { service, base } = await planWithUnsavedEdit(false);
    await service.remove("team", "Plan.md", { name: "Bo" });
    const [removal, edit] = await lastCommits(base, 2);
    expect(edit).toBe("Ada: Edit Plan");
    expect(removal.startsWith("Bo: ")).toBe(true);
  }, 30_000);

  test("a new page does not take a save made just before it into its own commit", async () => {
    const { service, collab, base } = await planWithUnsavedEdit(false);
    // Ada's save lands after the new page's own flush of waiting commits
    // and before the page is made.
    const flushCommits = service.flushCommits.bind(service);
    let saved = false;
    service.flushCommits = async (space) => {
      await flushCommits(space);
      if (saved) return;
      saved = true;
      await collab.flush("team", ["Plan.md"]);
    };
    await service.createPage("team", { title: "Other" }, { name: "Bo" });
    expect(saved).toBe(true);
    expect(await lastCommits(base, 2)).toEqual([
      "Bo: Create Other",
      "Ada: Edit Plan",
    ]);
  }, 30_000);

  const ALREADY = "A page is already at this path";

  test("a page made at a path is published like any other write", async () => {
    const { service, base } = await setup();
    await service.tree("team");
    const page = await service.createAt(
      "team",
      "Plans/Q2.md",
      "# Q2\n",
      { name: "Agent" },
      "Start the Q2 plan",
    );
    expect(await shared(base, "Plans/Q2.md")).toBe("# Q2\n");
    expect((await service.read("team", "Plans/Q2.md", true)).version).toBe(
      page.version,
    );
    const log = await git(["log", "-1", "--format=%an: %s"], {
      cwd: join(base, "work", "team"),
    });
    expect(log.stdout.trim()).toBe("Agent: Start the Q2 plan");
  }, 30_000);

  test("a page is not made at a path where one is", async () => {
    const { service, base } = await readPlan();
    await expect(service.createAt("team", "Plan.md", BY_AGENT)).rejects.toThrow(
      ALREADY,
    );
    expect(await shared(base, "Plan.md")).toBe(TEMPLATE);
  }, 30_000);

  test("a page is not made over one pushed there and not taken yet", async () => {
    const { service, base } = await setup();
    await service.tree("team");
    await pushSteps(base, [
      (clone) => writeFile(join(clone, "Plan.md"), TEMPLATE),
    ]);
    await expect(service.createAt("team", "Plan.md", BY_AGENT)).rejects.toThrow(
      ALREADY,
    );
    expect(await shared(base, "Plan.md")).toBe(TEMPLATE);
    expect((await service.read("team", "Plan.md")).markdown).toBe(TEMPLATE);
  }, 30_000);

  test("a page is not made over one pushed there while it was being published", async () => {
    const { service, base } = await setup();
    await service.tree("team");
    // The path is free when the write looks. Someone's page lands there
    // before the write is offered: it is refused, and looks again.
    const openStage = service["openStage"].bind(service);
    let pushed = false;
    service["openStage"] = async (space) => {
      if (!pushed) {
        pushed = true;
        await pushSteps(base, [
          (clone) => writeFile(join(clone, "Plan.md"), TEMPLATE),
        ]);
      }
      return openStage(space);
    };
    await expect(service.createAt("team", "Plan.md", BY_AGENT)).rejects.toThrow(
      ALREADY,
    );
    expect(pushed).toBe(true);
    expect(await shared(base, "Plan.md")).toBe(TEMPLATE);
    expect((await service.read("team", "Plan.md")).markdown).toBe(TEMPLATE);
  }, 30_000);

  test("a write from a read commits what an open editor had typed in the editor's name", async () => {
    const { service, base, version } = await planWithUnsavedEdit(false);
    // Ada has typed "Soon. " and not saved. The agent's write saves her
    // room first, and her edit goes into history before the agent's own.
    await service.writePage(
      "team",
      "Plan.md",
      "# Plan for Q2\n\nLaunch in March.\n",
      { name: "Agent" },
      undefined,
      undefined,
      version,
    );
    const log = await git(["log", "--format=%an: %s", "--", "Plan.md"], {
      cwd: join(base, "work", "team"),
    });
    expect(log.stdout.trim().split("\n")).toEqual([
      "Agent: Update Plan",
      "Ada: Edit Plan",
      "Open Session: Create Plan",
    ]);
    expect(await shared(base, "Plan.md")).toBe(
      "# Plan for Q2\n\nSoon. Launch in March.\n",
    );
  }, 30_000);

  test("a write from a read holds the page's editors from its flush until it is published", async () => {
    const { service, collab, clients, base } = await setup();
    const { version } = await service.createPage("team", {
      title: "Plan",
      markdown: "# Plan\n\nLaunch in March.\n\nBudget next.\n",
    });
    const a = new FakeClient("a", collab);
    clients.set("a", a);
    await collab.open("a", "team", "Plan.md", { name: "Ada" });
    a.hello();
    const block = (index: number) =>
      (a.doc.getXmlFragment("default").get(index) as Y.XmlElement).get(
        0,
      ) as Y.XmlText;
    // Ada has typed in the last line and not saved.
    block(2).insert(0, "Then: ");
    const room = [...collab["rooms"].values()][0];
    const roomText = () => room.doc.getXmlFragment("default").toString();
    // While her room is being saved for the write, she types again: she
    // changes March to April, the line the agent is about to change.
    const savePage = service.savePage.bind(service);
    let typed = false;
    let heldBack = false;
    service.savePage = async (space, page, markdown, authors, from) => {
      if (!typed) {
        typed = true;
        block(1).delete(10, 5);
        block(1).insert(10, "April");
        // Sent, and not taken into the room: it is not in the save under
        // way, so the write must not be checked as if it were.
        heldBack = !roomText().includes("April");
      }
      return savePage(space, page, markdown, authors, from);
    };
    await service.writePage(
      "team",
      "Plan.md",
      "# Plan\n\nLaunch in May.\n\nBudget next.\n",
      undefined,
      undefined,
      undefined,
      version,
    );
    expect(typed).toBe(true);
    expect(heldBack).toBe(true);
    // Published against a page nobody had changed there yet.
    expect(await shared(base, "Plan.md")).toBe(
      "# Plan\n\nLaunch in May.\n\nThen: Budget next.\n",
    );
    // Her edit was only held, not dropped: it lands on the page after.
    await tick(50);
    expect(roomText()).toContain("April");
  }, 30_000);

  test("a write from a read holds what an editor sent while its room was still loading", async () => {
    const { service, collab, clients, base } = await setup();
    const { version } = await service.createPage("team", {
      title: "Plan",
      markdown: "# Plan\n\nLaunch in March.\n",
    });
    const a = new FakeClient("a", collab);
    clients.set("a", a);
    await collab.open("a", "team", "Plan.md", { name: "Ada" });
    a.hello();
    collab.close("a");
    expireRooms(collab);
    await until(() => collab["rooms"].size === 0);
    // Ada is back with the page she had, and its room takes a while to
    // load. What she sends meanwhile waits for it: she changes March to
    // April, the line the agent is about to change.
    const loading = Promise.withResolvers<void>();
    const readSource = service.readSource.bind(service);
    service.readSource = async (space, path) => {
      await loading.promise;
      return readSource(space, path);
    };
    const opening = collab.open("a", "team", "Plan.md", { name: "Ada" });
    expect(collab["conns"].get("a")?.queue).toEqual([]);
    a.hello();
    const words = (a.doc.getXmlFragment("default").get(1) as Y.XmlElement).get(
      0,
    ) as Y.XmlText;
    words.delete(10, 5);
    words.insert(10, "April");
    const roomText = () =>
      [...collab["rooms"].values()][0].doc.getXmlFragment("default").toString();
    // The room is loaded once the write has flushed it, and before the
    // write is checked and published.
    const flushOpen = service.hooks.flushOpen!;
    let heldBack = false;
    service.hooks.flushOpen = async (space, path, strict) => {
      await flushOpen(space, path, strict);
      loading.resolve();
      await opening;
      heldBack = !roomText().includes("April");
    };
    await service.writePage(
      "team",
      "Plan.md",
      "# Plan\n\nLaunch in May.\n",
      undefined,
      undefined,
      undefined,
      version,
    );
    expect(heldBack).toBe(true);
    expect(await shared(base, "Plan.md")).toBe("# Plan\n\nLaunch in May.\n");
    // Held, not dropped: her edit reaches the page after the write.
    await tick(50);
    expect(roomText()).toContain("April");
  }, 30_000);

  test("a flush queued behind a write from a read leaves that write the authors of what it commits", async () => {
    const { service, base, version } = await planWithUnsavedEdit(false);
    // The write saves Ada's edit, then waits for the space behind other
    // work. A flush asked for meanwhile is queued behind the write: the
    // write commits her edit, so her name must still be there for it.
    const busy = Promise.withResolvers<void>();
    const flushOpen = service.hooks.flushOpen!;
    let flushed: Promise<void> | undefined;
    service.hooks.flushOpen = async (space, path, strict) => {
      await flushOpen(space, path, strict);
      void service["exclusive"]("team", () => busy.promise);
      setTimeout(() => {
        flushed = service.flushCommits("team");
        busy.resolve();
      }, 20);
    };
    await service.writePage(
      "team",
      "Plan.md",
      "# Plan for Q2\n\nLaunch in March.\n",
      { name: "Agent" },
      undefined,
      undefined,
      version,
    );
    await flushed;
    const log = await git(["log", "--format=%an: %s", "--", "Plan.md"], {
      cwd: join(base, "work", "team"),
    });
    expect(log.stdout.trim().split("\n")).toEqual([
      "Agent: Update Plan",
      "Ada: Edit Plan",
      "Open Session: Create Plan",
    ]);
  }, 30_000);

  test("a failure to store an editor's state does not stop a read or write of the page", async () => {
    const { service, collab, base, version } = await planWithUnsavedEdit(false);
    // The Markdown can be written; the state file beside it cannot.
    collab["saveState"] = async () => {
      throw new Error("EACCES");
    };
    const read = await service.read("team", "Plan.md", true);
    expect(read.markdown).toBe("# Plan\n\nSoon. Launch in March.\n");
    const page = await service.writePage(
      "team",
      "Plan.md",
      "# Plan for Q2\n\nLaunch in March.\n",
      undefined,
      undefined,
      undefined,
      version,
    );
    expect(page.markdown).toBe("# Plan for Q2\n\nSoon. Launch in March.\n");
    expect(await shared(base, "Plan.md")).toBe(page.markdown);
  }, 30_000);

  test("a write from a read waits for edits an open editor could not save yet", async () => {
    const { service, collab, clients, base } = await setup();
    await service.createPage("team", {
      title: "Plan",
      markdown: "# Plan\n\nLaunch in March.\n",
    });
    const read = await service.read("team", "Plan.md", true);
    const a = new FakeClient("a", collab);
    clients.set("a", a);
    await collab.open("a", "team", "Plan.md", { name: "Ada" });
    a.hello();
    // Ada changes March to April. The checkout cannot be written for a
    // moment: both saves the write asks of her room fail (the one made
    // when her room is held, and the one that must succeed), then a save
    // would work.
    const paragraph = a.doc.getXmlFragment("default").get(1) as Y.XmlElement;
    const words = paragraph.get(0) as Y.XmlText;
    words.delete(10, 5);
    words.insert(10, "April");
    const takeRemote = service["takeRemote"].bind(service);
    let failures = 2;
    service["takeRemote"] = async (space) => {
      if (failures-- > 0) throw new Error("index.lock");
      return takeRemote(space);
    };
    service["state"]("team").owed = true;
    const write = () =>
      service.writePage(
        "team",
        "Plan.md",
        "# Plan\n\nLaunch in May.\n",
        undefined,
        undefined,
        undefined,
        read.version,
      );
    // The agent's write flushes her room first, and that fails: it does
    // not go on to check itself against a file without her edit.
    await expect(write()).rejects.toThrow("could not be saved just now");
    expect(await shared(base, "Plan.md")).toBe("# Plan\n\nLaunch in March.\n");
    // Tried again once her edit is in, it gets the conflict it is owed.
    const file = join(base, "work", "team", "Plan.md");
    await until(async () => (await readFile(file, "utf8")).includes("April"));
    await expect(write()).rejects.toThrow("changed where you edited it");
    await service.flushCommits("team");
    expect(await shared(base, "Plan.md")).toBe("# Plan\n\nLaunch in April.\n");
  }, 30_000);

  test("a write is answered with the text of the commit it names, whatever is typed meanwhile", async () => {
    const { service, base, a } = await planWithUnsavedEdit(false);
    const text = async (version: string, path: string) =>
      (
        await git(["show", `${version}:${path}`], {
          cwd: join(base, "work", "team"),
        })
      ).stdout;
    // The editor has typed "Soon. " and not saved. Answering with a read
    // made after the write would save that and return it, under a commit
    // that does not have it.
    const page = await service.writePage(
      "team",
      "Plan.md",
      "# Plan\n\nLaunch in March.\n\nBudget next.\n",
    );
    expect(page.markdown).toBe(await text(page.version!, "Plan.md"));
    expect(a.text()).toContain("Budget next.");
    const made = await service.createPage("team", {
      title: "Brief",
      markdown: "First.\n",
    });
    expect(made.markdown).toBe(await text(made.version!, made.path));
  }, 30_000);

  test("a write from a read still merges with edits made since, and one with no read makes the page", async () => {
    const { service } = await setup();
    await service.createPage("team", {
      title: "Plan",
      markdown: "One.\n\nTwo.\n",
    });
    const read = await service.read("team", "Plan.md", true);
    await service.writePage("team", "Plan.md", "One.\n\nTwo, by hand.\n");
    const merged = await service.writePage(
      "team",
      "Plan.md",
      "One, by agent.\n\nTwo.\n",
      undefined,
      undefined,
      read.markdown,
      read.version,
    );
    expect(merged.markdown).toBe("One, by agent.\n\nTwo, by hand.\n");
    const made = await service.writePage("team", "New.md", "Fresh.\n");
    expect(made.markdown).toBe("Fresh.\n");
  }, 30_000);

  test("a page that was a link between two pushed commits is another page", async () => {
    const { service, collab, clients, base } = await setup();
    const markdown = "# Plan\n\nLaunch in March.\n";
    const { version } = await service.createPage("team", {
      title: "Plan",
      markdown,
    });
    const a = new FakeClient("a", collab);
    clients.set("a", a);
    await collab.open(
      "a",
      "team",
      "Plan.md",
      { name: "Ada" },
      { path: "Plan.md", version: version! },
    );
    a.hello();
    const secret = join(base, "secret.md");
    await writeFile(secret, "Salary bands 42.\n");
    // The page becomes a link, then a new file with the old text: across
    // the push nothing changed.
    await pushSteps(base, [
      async (clone) => {
        await rm(join(clone, "Plan.md"));
        await symlink(secret, join(clone, "Plan.md"));
      },
      async (clone) => {
        await rm(join(clone, "Plan.md"));
        await writeFile(join(clone, "Plan.md"), markdown);
      },
    ]);
    await service.syncFromBare("team");
    await tick(50);
    expect(await service.locate("team", "Plan.md", version!)).toBeNull();
    expect(a.controls).toContainEqual({
      t: "error",
      message: "This page was deleted, moved out of this space, or replaced.",
    });
  }, 30_000);

  test("a link already in a checkout is not read or written through, and goes on the next start", async () => {
    const { service, base } = await setup();
    await service.tree("team");
    const secret = join(base, "secret.md");
    await writeFile(secret, "# Secret\n\nSalary bands 42.\n");
    const work = join(base, "work", "team");
    // As a checkout made before links were kept out could hold one.
    await symlink(secret, join(work, "Old.md"));
    await git(["add", "Old.md"], { cwd: work });
    await git(["commit", "-qm", "Link"], { cwd: work });
    expect(await service.readSource("team", "Old.md")).toBeNull();
    expect(await service.readFile("team", "Old.md")).toBeNull();
    await expect(service.read("team", "Old.md")).rejects.toThrow();
    await expect(
      service.savePage("team", () => "Old.md", "Overwritten.\n", []),
    ).rejects.toThrow();
    await expect(
      service.writePage("team", "Old.md", "Overwritten.\n"),
    ).rejects.toThrow();
    expect(await readFile(secret, "utf8")).toContain("Salary bands 42.");
    await service.close();
    const restarted = new DocsService({ base });
    await restarted.tree("team");
    expect(await lstat(join(work, "Old.md")).catch(() => null)).toBeNull();
    expect(await readFile(secret, "utf8")).toContain("Salary bands 42.");
    await restarted.close();
  }, 30_000);

  test("a page renamed away and back keeps its pinned editor and its edits", async () => {
    const { service, collab, clients, base } = await setup();
    const { version } = await service.createPage("team", {
      title: "Plan",
      markdown: "# Plan\n\nLaunch in March.\n",
    });
    const a = new FakeClient("a", collab);
    clients.set("a", a);
    await collab.open(
      "a",
      "team",
      "Plan.md",
      { name: "Ada" },
      { path: "Plan.md", version: version! },
    );
    a.hello();
    const paragraph = a.doc.getXmlFragment("default").get(1) as Y.XmlElement;
    (paragraph.get(0) as Y.XmlText).insert(0, "Unsaved. ");
    await divergeCheckout(base);
    const mv = (from: string, to: string) => async (clone: string) => {
      await git(["mv", from, to], { cwd: clone });
    };
    await pushSteps(base, [
      mv("Plan.md", "Roadmap.md"),
      mv("Roadmap.md", "Plan.md"),
    ]);
    await service.syncFromBare("team");
    await tick(50);
    expect(a.controls).not.toContainEqual(
      expect.objectContaining({ t: "error" }),
    );
    expect(await service.locate("team", "Plan.md", version!)).toBe("Plan.md");
    await collab.flush("team", []);
    const file = await readFile(join(base, "work", "team", "Plan.md"), "utf8");
    expect(file).toContain("Unsaved. Launch in March.");
  }, 30_000);

  test("pages that swap paths in a push each keep their room and edits", async () => {
    const { service, collab, clients, base } = await setup();
    const pages = new Map<string, { version: string; client: FakeClient }>();
    for (const title of ["Plan", "Roadmap"]) {
      const { version } = await service.createPage("team", {
        title,
        markdown: `# ${title}\n\nAbout ${title.toLowerCase()}.\n`,
      });
      const client = new FakeClient(title, collab);
      clients.set(title, client);
      await collab.open(
        title,
        "team",
        `${title}.md`,
        { name: title },
        { path: `${title}.md`, version: version! },
      );
      client.hello();
      const paragraph = client.doc
        .getXmlFragment("default")
        .get(1) as Y.XmlElement;
      (paragraph.get(0) as Y.XmlText).insert(0, `${title} typed. `);
      pages.set(title, { version: version!, client });
    }
    await divergeCheckout(base);
    const mv = (from: string, to: string) => async (clone: string) => {
      await git(["mv", from, to], { cwd: clone });
    };
    await pushSteps(base, [
      mv("Plan.md", "Temp.md"),
      mv("Roadmap.md", "Plan.md"),
      mv("Temp.md", "Roadmap.md"),
    ]);
    await service.syncFromBare("team");
    await tick(50);
    for (const { client } of pages.values())
      expect(client.controls).not.toContainEqual(
        expect.objectContaining({ t: "error" }),
      );
    expect(
      await service.locate("team", "Plan.md", pages.get("Plan")!.version),
    ).toBe("Roadmap.md");
    expect(
      await service.locate("team", "Roadmap.md", pages.get("Roadmap")!.version),
    ).toBe("Plan.md");
    await collab.flush("team", []);
    const read = (path: string) =>
      readFile(join(base, "work", "team", path), "utf8");
    expect(await read("Roadmap.md")).toContain("Plan typed. About plan.");
    expect(await read("Plan.md")).toContain("Roadmap typed. About roadmap.");
  }, 30_000);

  test("a page deleted before another moves to its path closes its room first", async () => {
    const { service, collab, clients, base } = await setup();
    const open = new Map<string, FakeClient>();
    for (const title of ["Plan", "Roadmap"]) {
      const { version } = await service.createPage("team", {
        title,
        markdown: `# ${title}\n\nAbout ${title.toLowerCase()}.\n`,
      });
      const client = new FakeClient(title, collab);
      clients.set(title, client);
      await collab.open(
        title,
        "team",
        `${title}.md`,
        { name: title },
        { path: `${title}.md`, version: version! },
      );
      client.hello();
      open.set(title, client);
    }
    const type = (title: string, text: string) => {
      const paragraph = open
        .get(title)!
        .doc.getXmlFragment("default")
        .get(1) as Y.XmlElement;
      (paragraph.get(0) as Y.XmlText).insert(0, text);
    };
    type("Plan", "Plan typed. ");
    type("Roadmap", "Old roadmap typed. ");
    await divergeCheckout(base);
    await pushSteps(base, [
      async (clone) => {
        await git(["rm", "-q", "Roadmap.md"], { cwd: clone });
      },
      async (clone) => {
        await git(["mv", "Plan.md", "Roadmap.md"], { cwd: clone });
      },
    ]);
    await service.syncFromBare("team");
    await tick(50);
    expect(open.get("Roadmap")!.controls).toContainEqual({ t: "removed" });
    expect(open.get("Plan")!.controls).toContainEqual({
      t: "moved",
      path: "Roadmap.md",
    });
    // The old editor keeps typing: none of it reaches the page now there.
    type("Roadmap", "Still typing. ");
    await tick(50);
    await collab.flush("team", []);
    const file = await readFile(
      join(base, "work", "team", "Roadmap.md"),
      "utf8",
    );
    expect(file).toContain("Plan typed. About plan.");
    expect(file).not.toContain("roadmap");
    expect(file).not.toContain("typing");
  }, 30_000);

  for (const [when, leave] of [
    ["closes its tab", "close"],
    ["closes its tab and the room's grace runs out", "expire"],
    ["stays beside an editor who opened the path", "stay"],
  ] as const)
    test(`an edit queued behind a push that replaced its page writes nothing when the pinned editor ${when}`, async () => {
      const { service, collab, clients, base } = await setup();
      const markdown = "# Plan\n\nLaunch in March.\n";
      const { version } = await service.createPage("team", {
        title: "Plan",
        markdown,
      });
      const a = new FakeClient("a", collab);
      clients.set("a", a);
      await collab.open(
        "a",
        "team",
        "Plan.md",
        { name: "Ada" },
        { path: "Plan.md", version: version! },
      );
      a.hello();
      if (leave === "stay") {
        const b = new FakeClient("b", collab);
        clients.set("b", b);
        await collab.open("b", "team", "Plan.md", { name: "Bo" });
        b.hello();
      }
      // From the same template: the new file has the old one's bytes.
      await pushReplacement(base, markdown);
      let release = () => {};
      const held = new Promise<void>((resolve) => (release = resolve));
      const gate = service["exclusive"]("team", () => held);
      const queued = service["state"]("team").queue;
      const sync = service.syncFromBare("team");
      for (let i = 0; service["state"]("team").queue === queued; i++) {
        if (i > 500) throw new Error("the sync never queued its merge");
        await tick(10);
      }
      // The edit reaches the room; its save queues behind the merge.
      const paragraph = a.doc.getXmlFragment("default").get(1) as Y.XmlElement;
      (paragraph.get(0) as Y.XmlText).insert(0, "Typed. ");
      await tick(20);
      if (leave === "stay") void collab.flush("team", []);
      else collab.close("a");
      await tick(20);
      // Thirty seconds later: the save still waits for the lock.
      if (leave === "expire")
        for (const room of collab["rooms"].values()) collab["dispose"](room);
      await tick(20);
      release();
      await Promise.all([gate, sync]);
      await collab.flush("team", []);
      await tick(50);
      const file = await readFile(
        join(base, "work", "team", "Plan.md"),
        "utf8",
      );
      expect(file).toBe(markdown);
    }, 30_000);

  /** The epoch of the document a client was told it joined. */
  const epochOf = (client: FakeClient) =>
    client.controls
      .map((c) =>
        z.object({ t: z.literal("hello"), epoch: z.string() }).safeParse(c),
      )
      .find((r) => r.success)?.data?.epoch;

  /** Let a closed room's grace run out, as its timer would. */
  function expireRooms(collab: DocsCollab) {
    for (const room of collab["rooms"].values()) {
      if (room.closeTimer) clearTimeout(room.closeTimer);
      room.closeTimer = null;
      collab["dispose"](room);
    }
  }

  test("an editor back after its room closed starts over on a page a push replaced", async () => {
    const { service, collab, clients, base } = await setup();
    const markdown = "# Plan\n\nLaunch in March.\n";
    await service.createPage("team", { title: "Plan", markdown });
    const b = new FakeClient("b", collab);
    clients.set("b", b);
    await collab.open("b", "team", "Plan.md", { name: "Bo" });
    b.hello();
    await tick(20);
    const before = epochOf(b);
    expect(before).toBeString();
    const paragraph = b.doc.getXmlFragment("default").get(1) as Y.XmlElement;
    (paragraph.get(0) as Y.XmlText).insert(0, "Typed. ");
    await tick(20);
    // Bo goes offline long enough for the room to close; its state stays.
    // His edit is saved and in the shared repository before the push.
    collab.close("b");
    await collab.flush("team", []);
    await service.flushCommits("team");
    expireRooms(collab);
    await until(() => collab["rooms"].size === 0);
    expect(collab["rooms"].size).toBe(0);
    await pushReplacement(base, markdown);
    await service.syncFromBare("team");
    const c = new FakeClient("c", collab);
    clients.set("c", c);
    await collab.open("c", "team", "Plan.md", { name: "Bo" });
    c.hello();
    await tick(20);
    // A new document: Bo's client resets instead of merging old edits.
    expect(epochOf(c)).toBeString();
    expect(epochOf(c)).not.toBe(before);
  }, 30_000);

  test("a state write under way when a push replaces the page does not bring its identity back", async () => {
    const { service, collab, clients, base } = await setup();
    const markdown = "# Plan\n\nLaunch in March.\n";
    await service.createPage("team", { title: "Plan", markdown });
    const b = new FakeClient("b", collab);
    clients.set("b", b);
    await collab.open("b", "team", "Plan.md", { name: "Bo" });
    b.hello();
    await tick(20);
    const before = epochOf(b);
    expect(before).toBeString();
    // The room is storing its state (after an edit or a merge) as a push
    // that replaced the page retires it; nothing retires it again.
    const [room] = collab["rooms"].values();
    const writing = collab["saveState"](room);
    collab.retire("team", "Plan.md");
    await writing.catch(() => {});
    await tick(50);
    const c = new FakeClient("c", collab);
    clients.set("c", c);
    await collab.open("c", "team", "Plan.md", { name: "Bo" });
    c.hello();
    await tick(20);
    expect(epochOf(c)).toBeString();
    expect(epochOf(c)).not.toBe(before);
  }, 30_000);

  test("state writes queued before a move land before it, so the moved state keeps the latest edits", async () => {
    const { service, collab, clients } = await setup();
    const markdown = "# Plan\n\nLaunch in March.\n";
    await service.createPage("team", { title: "Plan", markdown });
    const b = new FakeClient("b", collab);
    clients.set("b", b);
    await collab.open("b", "team", "Plan.md", { name: "Bo" });
    b.hello();
    await tick(20);
    const [room] = collab["rooms"].values();
    // A state write is under way when an outside edit adds a paragraph,
    // whose state write queues behind it; then a rename moves the page.
    const writing = collab["saveState"](room);
    collab["mergeFile"](
      room,
      "# Plan\n\nLaunch in March.\n\nShip the beta.\n",
      room.lastWritten,
    );
    collab.move("team", new Map([["Plan.md", "Roadmap.md"]]));
    await writing.catch(() => {});
    await tick(50);
    expect(b.text()).toContain("Ship the beta.");
    // Bo edits the new paragraph offline.
    collab.close("b");
    const added = b.doc.getXmlFragment("default").get(2) as Y.XmlElement;
    (added.get(0) as Y.XmlText).insert(0, "Soon: ");
    // The moved state has the paragraph with the IDs Bo's edit targets.
    const state = await collab["loadState"]("team", "Roadmap.md");
    expect(state).not.toBeNull();
    const reloaded = new Y.Doc();
    Y.applyUpdate(reloaded, state!);
    expect(reloaded.getXmlFragment("default").toString()).toContain(
      "Ship the beta.",
    );
    Y.applyUpdate(
      reloaded,
      Y.encodeStateAsUpdate(b.doc, Y.encodeStateVector(reloaded)),
    );
    const text = reloaded.getXmlFragment("default").toString();
    expect(text).toContain("Soon: Ship the beta.");
    expect(text.split("Ship the beta.").length).toBe(2);
    expect(await collab["loadState"]("team", "Plan.md")).toBeNull();
  }, 30_000);

  test("a room someone rejoined and left again winds down after their save", async () => {
    const { service, collab, clients, base } = await setup();
    await service.createPage("team", {
      title: "Plan",
      markdown: "# Plan\n\nLaunch in March.\n",
    });
    const type = (client: FakeClient, text: string) => {
      const paragraph = client.doc
        .getXmlFragment("default")
        .get(1) as Y.XmlElement;
      (paragraph.get(0) as Y.XmlText).insert(0, text);
    };
    const a = new FakeClient("a", collab);
    clients.set("a", a);
    await collab.open("a", "team", "Plan.md", { name: "Ada" });
    a.hello();
    await tick(20);
    // Ada's last save waits for the space's lock when her room's grace
    // runs out.
    let release = () => {};
    const held = new Promise<void>((resolve) => (release = resolve));
    const gate = service["exclusive"]("team", () => held);
    type(a, "First. ");
    await tick(20);
    collab.close("a");
    await tick(20);
    expireRooms(collab);
    // She comes back to the same room, types, and leaves again.
    const b = new FakeClient("b", collab);
    clients.set("b", b);
    await collab.open("b", "team", "Plan.md", { name: "Ada" });
    b.hello();
    await tick(20);
    type(b, "Second. ");
    await tick(20);
    collab.close("b");
    release();
    await gate;
    const read = () => readFile(join(base, "work", "team", "Plan.md"), "utf8");
    await until(async () => (await read()).includes("Second. "));
    expect(await read()).toContain("Second. First. Launch in March.");
  }, 30_000);

  test("saves queued behind a push's merge follow it: moved pages save where they went, ended ones write nothing", async () => {
    const { service, collab, clients, base } = await setup();
    const open = new Map<string, FakeClient>();
    for (const title of ["Plan", "Roadmap"]) {
      const { version } = await service.createPage("team", {
        title,
        markdown: `# ${title}\n\nAbout ${title.toLowerCase()}.\n`,
      });
      const client = new FakeClient(title, collab);
      clients.set(title, client);
      await collab.open(
        title,
        "team",
        `${title}.md`,
        { name: title },
        { path: `${title}.md`, version: version! },
      );
      client.hello();
      open.set(title, client);
    }
    const type = (title: string, text: string) => {
      const paragraph = open
        .get(title)!
        .doc.getXmlFragment("default")
        .get(1) as Y.XmlElement;
      (paragraph.get(0) as Y.XmlText).insert(0, text);
    };
    await divergeCheckout(base);
    await pushSteps(base, [
      async (clone) => {
        await git(["rm", "-q", "Roadmap.md"], { cwd: clone });
      },
      async (clone) => {
        await git(["mv", "Plan.md", "Roadmap.md"], { cwd: clone });
      },
    ]);
    // Hold the space's lock until the sync has queued its merge, then
    // queue both rooms' saves behind it, with the paths they had.
    let release = () => {};
    const held = new Promise<void>((resolve) => (release = resolve));
    const gate = service["exclusive"]("team", () => held);
    const queued = service["state"]("team").queue;
    const sync = service.syncFromBare("team");
    for (let i = 0; service["state"]("team").queue === queued; i++) {
      if (i > 500) throw new Error("the sync never queued its merge");
      await tick(10);
    }
    type("Plan", "Plan typed. ");
    type("Roadmap", "Old roadmap typed. ");
    const saves = collab.flush("team", []);
    await tick(20);
    release();
    await Promise.all([gate, sync, saves]);
    await collab.flush("team", []);
    const file = await readFile(
      join(base, "work", "team", "Roadmap.md"),
      "utf8",
    );
    expect(file).toContain("Plan typed. About plan.");
    expect(file).not.toContain("roadmap");
    const left = await readFile(join(base, "work", "team", "Plan.md"), "utf8")
      .then(() => true)
      .catch(() => false);
    expect(left).toBe(false);
  }, 30_000);

  test("a page deleted beside an identical new page is not followed there", async () => {
    const { service, collab, clients, base } = await setup();
    const markdown = "# Plan\n\nLaunch in March.\n";
    const { version } = await service.createPage("team", {
      title: "Plan",
      markdown,
    });
    const a = new FakeClient("a", collab);
    clients.set("a", a);
    await collab.open(
      "a",
      "team",
      "Plan.md",
      { name: "Ada" },
      { path: "Plan.md", version: version! },
    );
    a.hello();
    await divergeCheckout(base);
    await pushSteps(base, [
      async (clone) => {
        await git(["rm", "-q", "Plan.md"], { cwd: clone });
      },
      async (clone) => {
        await writeFile(join(clone, "Roadmap.md"), markdown);
      },
    ]);
    await service.syncFromBare("team");
    await tick(50);
    expect(a.controls).toContainEqual({ t: "removed" });
    expect(await service.locate("team", "Plan.md", version!)).toBeNull();
  }, 30_000);

  test("a pinned editor leaves when its page is replaced by an identical one", async () => {
    const { service, collab, clients, base } = await setup();
    const markdown = "# Plan\n\nLaunch in March.\n";
    const { version } = await service.createPage("team", {
      title: "Plan",
      markdown,
    });
    const a = new FakeClient("a", collab);
    clients.set("a", a);
    await collab.open(
      "a",
      "team",
      "Plan.md",
      { name: "Ada" },
      { path: "Plan.md", version: version! },
    );
    a.hello();
    // From the same template: across the push nothing changed.
    await pushReplacement(base, markdown);
    await service.syncFromBare("team");
    await tick(50);
    expect(a.controls).toContainEqual({
      t: "error",
      message: "This page was deleted, moved out of this space, or replaced.",
    });
    expect(await service.locate("team", "Plan.md", version!)).toBeNull();
  }, 30_000);

  test("a page replaced in commits a merge brings in is not the pinned page", async () => {
    const { service, base } = await setup();
    const { version } = await service.createPage("team", {
      title: "Plan",
      markdown: "# Plan\n\nLaunch in March.\n",
    });
    // The checkout has a commit the shared repository lacks, so taking the
    // push makes a merge whose own diff shows Plan.md at most as edited.
    const work = join(base, "work", "team");
    await writeFile(join(work, "Other.md"), "# Other\n");
    await git(["add", "Other.md"], { cwd: work });
    await git(["commit", "-qm", "Local"], { cwd: work });
    await pushReplacement(base, "# Plan\n\nRun an April pilot.\n");
    await service.syncFromBare("team");
    const parents = (
      await git(["log", "-1", "--format=%P"], { cwd: work })
    ).stdout.trim();
    expect(parents.split(" ")).toHaveLength(2);
    expect(await service.locate("team", "Plan.md", version!)).toBeNull();
  }, 30_000);

  test("a pinned editor alone leaves, and its room writes nothing to the new file", async () => {
    const { service, collab, clients, base } = await setup();
    const { version } = await service.createPage("team", {
      title: "Plan",
      markdown: "# Plan\n\nLaunch in March.\n",
    });
    const a = new FakeClient("a", collab);
    clients.set("a", a);
    await collab.open(
      "a",
      "team",
      "Plan.md",
      { name: "Ada" },
      {
        path: "Plan.md",
        version: version!,
      },
    );
    a.hello();
    await pushFromOutside(base, moveRewriteReplace);
    await service.syncFromBare("team");
    await collab.flush("team", []);
    expect(await readFile(join(base, "work", "team", "Plan.md"), "utf8")).toBe(
      "# Plan\n\nRun an April pilot.\n",
    );
    expect(a.controls.some((c) => (c as { t: string }).t === "error")).toBe(
      true,
    );
  }, 30_000);

  test("a page a push renames takes its open editor along", async () => {
    const { service, collab, clients, base } = await setup();
    await service.createPage("team", {
      title: "Plan",
      markdown: "# Plan\n\nLaunch in March.\n",
    });
    const a = new FakeClient("a", collab);
    clients.set("a", a);
    await collab.open("a", "team", "Plan.md", { name: "Ada" });
    a.hello();
    await pushFromOutside(base, async (clone) => {
      await git(["mv", "Plan.md", "Q1 Plan.md"], { cwd: clone });
    });
    await service.syncFromBare("team");
    await tick(50);
    expect(a.controls).toContainEqual({ t: "moved", path: "Q1 Plan.md" });
    const paragraph = a.doc.getXmlFragment("default").get(1) as Y.XmlElement;
    (paragraph.get(0) as Y.XmlText).insert(0, "Soon. ");
    await collab.flush("team", []);
    expect(
      await readFile(join(base, "work", "team", "Q1 Plan.md"), "utf8"),
    ).toContain("Soon. Launch in March.");
  }, 30_000);

  test("a pinned editor opens the page it pinned, not one that took its path", async () => {
    const { service, collab, clients } = await setup();
    const { version } = await service.createPage("team", {
      title: "Plan",
      markdown: "The original\n",
    });
    await service.move("team", "Plan.md", "Q1 Plan.md");
    await service.createPage("team", { title: "Plan", markdown: "Other\n" });
    const a = new FakeClient("a", collab);
    clients.set("a", a);
    // The client still knows the page as Plan.md, e.g. reconnecting.
    await collab.open(
      "a",
      "team",
      "Plan.md",
      { name: "Ada" },
      {
        path: "Plan.md",
        version: version!,
      },
    );
    a.hello();
    expect(a.text()).toContain("The original");
    expect(a.controls).toContainEqual({ t: "moved", path: "Q1 Plan.md" });
  }, 30_000);

  test("a pinned editor waits out a move that starts while it looks", async () => {
    const { service, collab, clients } = await setup();
    const { version } = await service.createPage("team", {
      title: "Plan",
      markdown: "The original\n",
    });
    const a = new FakeClient("a", collab);
    clients.set("a", a);
    // The rename and a new page at the old path land while the editor
    // is looking its page up.
    const opening = collab.open(
      "a",
      "team",
      "Plan.md",
      { name: "Ada" },
      {
        path: "Plan.md",
        version: version!,
      },
    );
    await service.move("team", "Plan.md", "Q1 Plan.md");
    await service.createPage("team", { title: "Plan", markdown: "Other\n" });
    await opening;
    a.hello();
    expect(a.text()).toContain("The original");
  }, 30_000);

  test("a pinned editor of a deleted page is told it is gone", async () => {
    const { service, collab, clients } = await setup();
    const { version } = await service.createPage("team", {
      title: "Plan",
      markdown: "The original\n",
    });
    await service.remove("team", "Plan.md");
    await service.createPage("team", { title: "Plan", markdown: "Other\n" });
    const a = new FakeClient("a", collab);
    clients.set("a", a);
    await collab.open(
      "a",
      "team",
      "Plan.md",
      { name: "Ada" },
      {
        path: "Plan.md",
        version: version!,
      },
    );
    a.hello();
    expect(a.text()).not.toContain("Other");
    expect(a.controls).toContainEqual({
      t: "error",
      message: "This page was deleted, moved out of this space, or replaced.",
    });
  }, 30_000);

  test("a page's write carries the version that holds it", async () => {
    const { service, base } = await setup();
    const page = await service.writePage("team", "Note.md", "Hi\n");
    const shown = await git(["show", `${page.version}:Note.md`], {
      cwd: join(base, "work", "team"),
    });
    expect(shown.stdout).toBe("Hi\n");
  }, 30_000);

  test("a reopened room keeps its document identity", async () => {
    const { service, collab, clients } = await setup();
    await service.createPage("team", { title: "Same", markdown: "One\n" });
    const a = new FakeClient("a", collab);
    clients.set("a", a);
    await collab.open("a", "team", "Same.md", { name: "Ada" });
    a.hello();
    const epoch = a.doc.getMap("meta").get("epoch");
    collab.close("a");
    await tick(20);
    (collab as unknown as { rooms: Map<string, unknown> }).rooms.clear();
    const b = new FakeClient("b", collab);
    clients.set("b", b);
    await collab.open("b", "team", "Same.md", { name: "Bo" });
    b.hello();
    expect(b.doc.getMap("meta").get("epoch")).toBe(epoch);
    // Ada's old document merges without duplicating the page.
    Y.applyUpdate(b.doc, Y.encodeStateAsUpdate(a.doc));
    expect(b.doc.getXmlFragment("default").length).toBe(1);
  }, 30_000);
});
