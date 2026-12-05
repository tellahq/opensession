/**
 * Docs storage: one git repository per space, a working checkout the
 * service writes, and an in-memory index of pages (titles, icons, links,
 * text) rebuilt from the files.
 *
 * Hosted by docs-worker.ts, never on the gateway thread. Every filesystem
 * and git call is async; mutations of one space run one at a time.
 *
 * Layout under the docs directory:
 *
 *   repos/<space>.git   canonical bare repository (sessions clone this)
 *   work/<space>        the service's checkout; files are written here,
 *                       committed and pushed to the bare repository
 *   staging/<space>/    a page moving in from another space, committed
 *                       here until the bare repository has it
 */

import { createHash, randomUUID } from "node:crypto";
import {
  cp,
  lstat,
  mkdir,
  readFile,
  readdir,
  rename,
  rm,
  stat,
  writeFile,
} from "node:fs/promises";
import { join, sep } from "node:path";
import { git as runGit, isolatedGitEnv } from "../memory-repo/git";
import {
  DocsPathError,
  HIDDEN_DIRS,
  TEAM_SPACE,
  TRASH_DIR,
  basename,
  dirname,
  isEditablePagePath,
  isPagePath,
  joinPath,
  normalizeDocPath,
  pageFolder,
  pageTitle,
  relativeLink,
  resolveLink,
  safeFileName,
} from "../../shared/docs/paths";
import {
  frontmatterValue,
  isImagePath,
  type JSONNode,
} from "../../shared/docs/markdown";
import type {
  DocsActivity,
  DocsAuthor,
  DocsHistoryEntry,
  DocsPage,
  DocsSearchHit,
  DocsTreeEntry,
  DocsTrashEntry,
} from "../../shared/docs/types";
import { merge3 } from "./merge";
import { loadMarkdown, plainText, toMarkdown } from "./model";
import { WELCOME_PAGES } from "./welcome";

export class DocsError extends Error {
  constructor(
    message: string,
    readonly status = 400,
  ) {
    super(message);
    this.name = "DocsError";
  }
}

export interface DocsServiceOptions {
  base: string;
}

interface IndexedPage {
  path: string;
  title: string;
  icon: string | null;
  updatedAt: number;
  /** Resolved page paths this page links to. */
  links: string[];
  /** Wiki targets as written, resolved at query time. */
  wikiTargets: string[];
  text: string;
}

interface SpaceState {
  ready: Promise<void> | null;
  queue: Promise<unknown>;
  index: Map<string, IndexedPage> | null;
  indexing: Promise<Map<string, IndexedPage>> | null;
  /** Authors with edits written but not committed yet. */
  pendingAuthors: Map<string, DocsAuthor>;
  commitTimer: ReturnType<typeof setTimeout> | null;
  firstPendingAt: number;
  /** Commits that failed in a row; backs off the next try. */
  commitFailures: number;
  /** The commit of pending saves under way, if any (`flushCommits`). */
  flushing: Promise<void> | null;
  /** Pages a move is committing, new path to old. Their open editors are
   *  still at the old path until the commit is through (`merged`). */
  moving: ReadonlyMap<string, string> | null;
  /** The shared repository may hold commits this checkout must take
   *  before it changes anything else: a write it accepted that could not
   *  be brought into the checkout, or what was pushed while the process
   *  was down (`catchUp`). */
  owed: boolean;
  lastSync: number;
}

/** Hooks the collaboration layer installs to follow file changes. */
/** A file a merge changed, with what it held before (null: new). */
interface MergedFile {
  path: string;
  /** git's status letter: A, M, D, R (renamed from `from`), C (copied). */
  status: string;
  from?: string;
  before: string | null;
  /** The page that was at `path` is gone, followed commit by commit as
   *  `locate` does: whatever is there now is another page. */
  replaced?: boolean;
}

export interface DocsServiceHooks {
  /**
   * A page's file changed outside its live room (or the room is closed).
   * `before` is the file the change was made to, so an open room merges
   * the change with its own edits since then instead of taking the file.
   */
  onExternalWrite?: (
    space: string,
    path: string,
    markdown: string,
    before?: string | null,
  ) => void;
  /** Write a live room's unsaved edits to the page's file, so a read or a
   *  write from outside the room starts from what people see. */
  /** Save the page's open room. With `strict`, fail when that did not
   *  work: the caller is about to rely on the file having every edit. */
  flushOpen?: (space: string, path: string, strict?: boolean) => Promise<void>;
  /**
   * A move rewrote links in this page. An open page applies `edit` to its
   * live state, so edits not saved yet are kept, and saves the result.
   */
  onLinkRewrite?: (
    space: string,
    path: string,
    edit: (markdown: string) => string | null,
  ) => void;
  /**
   * Pages moved, from each key to its value, as one batch: rooms re-key
   * and their clients follow, so pages that swap paths keep their rooms.
   */
  onMove?: (space: string, moves: ReadonlyMap<string, string>) => void;
  /**
   * A page and its subpages are moving to another space: write the edits
   * their open rooms hold (applying held frames, until none is left) with
   * `write` and `commit` them, repeating while edits arrive during the
   * commit, then close the rooms in the same tick as the last check. A
   * failed write or commit keeps every room open and dirty, and rethrows,
   * so the edits save to the page where it still is. Called with the
   * move's locks held, so `write` and `commit` must not take them again.
   */
  handOff?: (
    space: string,
    paths: string[],
    write: (path: string, markdown: string) => Promise<void>,
    commit: () => Promise<void>,
  ) => Promise<void>;
  /** A page went to the trash; its room closes. */
  onRemove?: (space: string, path: string) => void;
  /**
   * A push changed this page while another page appeared beside it, so
   * which file the page became is unclear: editors who opened it as it
   * was written (pinned) leave; those who opened the path stay.
   */
  onUnclear?: (space: string, path: string) => void;
  /**
   * Write any pending edits of these pages to disk and hold new ones until
   * the returned release, so a move or delete works on their final state.
   * Release after `onMove` or `onRemove`: held edits then land on the
   * page's new path, or are dropped with the deleted page.
   */
  fence?: (space: string, paths: string[]) => Promise<() => void>;
  /**
   * Hold new editors of paths a move is about to create, until the
   * returned release (after `onMove` or the hand-off), so nobody opens a
   * copy before it is final.
   */
  reserve?: (space: string, paths: string[]) => () => void;
}

const COMMIT_IDLE_MS = 15_000;
const COMMIT_MAX_MS = 120_000;
/** How often a move or delete widens its fence to pages that appeared
 *  under it before it gives up and asks to be tried again. */
const FENCE_RETRIES = 5;
/** Backoff of a commit that failed (a held index lock), doubling up to
 *  the batch limit, until it succeeds. */
const COMMIT_RETRY_MS = 2_000;
/** How often a write made after a read is offered to the shared
 *  repository again, each time checked afresh against the push that beat
 *  it, before it fails. */
const PUBLISH_TRIES = 5;

/** A move's subtree gained a page while it waited for the lock. */
class FenceGrew extends Error {}
const SYNC_INTERVAL_MS = 3_000;
const TEXT_LIMIT = 50_000;

/** Who commits what Docs itself writes, as history shows it. Not proof of
 *  where a commit came from: a push can name anyone. Docs marks its own
 *  commits with a note in its checkout instead (OURS_NOTES). */
const DOCS_COMMITTER = {
  name: "Open Session Docs",
  email: "docs-service@opensession.local",
};

/** Notes on the commits Docs made itself, kept only in its checkout: they
 *  are never fetched or pushed, so a push cannot claim to be Docs. */
const OURS_NOTES = "docs-own";

/**
 * `git log` options that list one file's commits through its renames.
 *
 * A merge is shown as its change against its own line: with no diff of its
 * own (git's default) it has no file name, and a rename the merge itself
 * made, into the trash say, would end the list there.
 *
 * A commit is listed only after every commit that came from it. git keeps
 * one name for the file as it reads back, and by date alone it can reach
 * a commit down another merged line before the rename that came after
 * it, when their dates are the same or a clock was off, and then misses
 * the file there under its earlier name.
 */
const FOLLOW_FILE = [
  "--follow",
  "--diff-merges=first-parent",
  "--date-order",
] as const;

/**
 * git, with every path argument taken as the file it names. A page can be
 * called `Release [1].md`, which git would otherwise read as a pattern that
 * also matches `Release 1.md`.
 */
const git: typeof runGit = (args, opts = {}) =>
  runGit(args, {
    ...opts,
    env: { ...(opts.env ?? isolatedGitEnv()), GIT_LITERAL_PATHSPECS: "1" },
  });

function authorEnv(author?: DocsAuthor): Record<string, string> {
  const name = author?.name || "Open Session";
  const email = author?.email || "docs@opensession.local";
  return isolatedGitEnv({
    GIT_AUTHOR_NAME: name,
    GIT_AUTHOR_EMAIL: email,
    GIT_COMMITTER_NAME: DOCS_COMMITTER.name,
    GIT_COMMITTER_EMAIL: DOCS_COMMITTER.email,
  });
}

/** Note the checkout's HEAD as a commit Docs made (OURS_NOTES). */
async function markOurs(cwd: string, commit = "HEAD"): Promise<void> {
  await git(
    ["notes", `--ref=${OURS_NOTES}`, "add", "-f", "-m", OURS_NOTES, commit],
    {
      cwd,
      env: authorEnv(),
      check: false,
    },
  );
}

function sha(content: string | Uint8Array): string {
  return createHash("sha1").update(content).digest("hex");
}

function walkLinks(
  node: JSONNode,
  visit: (kind: "link" | "image" | "wiki", value: string) => void,
) {
  for (const mark of node.marks ?? [])
    if (mark.type === "link" && typeof mark.attrs?.href === "string")
      visit("link", mark.attrs.href);
  if (node.type === "image" && typeof node.attrs?.src === "string")
    visit(node.attrs.wiki ? "wiki" : "image", node.attrs.src);
  if (node.type === "wikiLink" && typeof node.attrs?.target === "string")
    visit("wiki", node.attrs.target);
  for (const child of node.content ?? []) walkLinks(child, visit);
}

/** Every spelling of a page's extension that `isPagePath` accepts, so
 *  `Plan.md` and `Plan.MD` are one name with one folder. */
function pageSpellings(stem: string): string[] {
  return [".md", ".MD", ".Md", ".mD"].map((ext) => `${stem}${ext}`);
}

/** Where wiki targets point before and after a move. */
export interface WikiResolution {
  before: (target: string, from: string) => string | null;
  after: (target: string, from: string) => string | null;
  /** A page in the layout after the move. */
  exists: (path: string) => boolean;
}

function splitWikiTarget(target: string): string {
  return target.split("#")[0].trim();
}

export class DocsService {
  private readonly spaces = new Map<string, SpaceState>();
  hooks: DocsServiceHooks = {};

  constructor(readonly opts: DocsServiceOptions) {}

  // -------------------------------------------------------------------------
  // Layout

  bareDir(space: string): string {
    return join(this.opts.base, "repos", `${space}.git`);
  }

  workDir(space: string): string {
    return join(this.opts.base, "work", space);
  }

  private abs(space: string, path: string): string {
    return join(this.workDir(space), ...path.split("/"));
  }

  private state(space: string): SpaceState {
    let state = this.spaces.get(space);
    if (!state) {
      state = {
        ready: null,
        queue: Promise.resolve(),
        index: null,
        indexing: null,
        pendingAuthors: new Map(),
        commitTimer: null,
        firstPendingAt: 0,
        commitFailures: 0,
        flushing: null,
        moving: null,
        owed: false,
        lastSync: 0,
      };
      this.spaces.set(space, state);
    }
    return state;
  }

  /** Run `task` after every earlier mutation of the space, with the
   *  checkout caught up on anything it owes (`catchUp`). */
  private exclusive<T>(space: string, task: () => Promise<T>): Promise<T> {
    const state = this.state(space);
    const step = async () => {
      await this.catchUp(space);
      return task();
    };
    const run = state.queue.then(step, step);
    state.queue = run.catch(() => {});
    return run;
  }

  /**
   * Run a change to the space's files that is committed on its own (a
   * move, a delete, a new page): `exclusive`, with the saves waiting for
   * their commit committed first, in their authors' names. The change's
   * commit takes everything in the checkout, so a save left waiting would
   * go into history as part of it, under the name of whoever made it.
   */
  private mutate<T>(space: string, task: () => Promise<T>): Promise<T> {
    return this.exclusive(space, async () => {
      await this.drain(space);
      return task();
    });
  }

  /** Commit the saves waiting for their commit (inside `exclusive`). */
  private async drain(space: string): Promise<void> {
    if (!this.state(space).firstPendingAt) return;
    try {
      await this.commitWaiting(space);
    } catch (error) {
      // Only the push failed: the saves are in history as their authors'
      // and the push is tried again, as after any commit.
      if ((await this.changedFiles(space)).length) throw error;
    }
  }

  /**
   * Take what the shared repository has when the checkout owes it that
   * (inside the space's queue). Until it has, nothing else runs: a save
   * written over a checkout that lacks a published write would be merged
   * with it afterwards, and win where both changed a line.
   */
  private async catchUp(space: string): Promise<void> {
    const state = this.state(space);
    if (!state.owed) return;
    await this.takeRemote(space);
    state.owed = false;
  }

  async ensureSpace(space: string): Promise<void> {
    const state = this.state(space);
    state.ready ??= this.createIfMissing(space).catch((error) => {
      state.ready = null;
      throw error;
    });
    return state.ready;
  }

  private async createIfMissing(space: string): Promise<void> {
    const bare = this.bareDir(space);
    const work = this.workDir(space);
    const hasBare = await stat(join(bare, "HEAD")).then(
      () => true,
      () => false,
    );
    const hasWork = await stat(join(work, ".git")).then(
      () => true,
      () => false,
    );
    if (hasBare && hasWork) {
      // Moves the process stopped in the middle of: never in the checkout.
      await rm(join(this.opts.base, "staging", space), {
        recursive: true,
        force: true,
      });
      await this.settleCheckout(space);
      await this.commitLeftovers(space);
      // The process may have stopped after the shared repository took a
      // write and before the checkout did.
      this.state(space).owed = true;
      return;
    }
    if (!hasBare) {
      await mkdir(bare, { recursive: true });
      await git(["init", "--bare", "-q", "-b", "main", bare]);
    }
    if (!hasWork) {
      await mkdir(work, { recursive: true });
      await git(["init", "-q", "-b", "main"], { cwd: work });
      await git(["config", "core.quotepath", "false"], { cwd: work });
      await git(["remote", "add", "origin", bare], { cwd: work });
      const remoteHead = await git(["ls-remote", "origin", "main"], {
        cwd: work,
      });
      if (remoteHead.stdout.trim()) {
        await git(["config", "core.symlinks", "false"], { cwd: work });
        await git(["fetch", "-q", "origin", "main"], { cwd: work });
        await git(["reset", "-q", "--hard", "origin/main"], { cwd: work });
        await this.settleCheckout(space);
        await git(["branch", "-q", "--set-upstream-to=origin/main"], {
          cwd: work,
        }).catch(() => {});
        return;
      }
    }
    // A new space starts with a short guide, so it never opens empty.
    const pages =
      space === TEAM_SPACE ? WELCOME_PAGES.team : WELCOME_PAGES.personal;
    for (const [path, content] of Object.entries(pages)) {
      const file = this.abs(space, path);
      await mkdir(dirname(file), { recursive: true });
      await writeFile(file, content);
    }
    await writeFile(join(work, ".gitignore"), ".obsidian/workspace*.json\n");
    await git(["config", "core.symlinks", "false"], { cwd: work });
    await git(["add", "-A"], { cwd: work });
    await git(["commit", "-q", "-m", "Create space"], {
      cwd: work,
      env: authorEnv(),
    });
    await markOurs(work);
    await git(["push", "-q", "-u", "origin", "main"], { cwd: work });
  }

  /**
   * Make an existing checkout safe to read and commit from: git writes a
   * link in the repository as a plain file from now on, a merge the process
   * stopped in the middle of is undone (committing its leftovers would
   * finish it with whatever git left), and links already there go.
   */
  private async settleCheckout(space: string): Promise<void> {
    const cwd = this.workDir(space);
    await git(["config", "core.symlinks", "false"], { cwd });
    await this.abortMerge(space);
    if (await this.dropLinks(space))
      await git(["push", "-q", "origin", "HEAD:main"], { cwd, check: false });
  }

  /** Undo a merge left unfinished in the checkout, if there is one. */
  private async abortMerge(space: string): Promise<void> {
    const cwd = this.workDir(space);
    const merging = await git(["rev-parse", "-q", "--verify", "MERGE_HEAD"], {
      cwd,
      check: false,
    });
    if (merging.code !== 0) return;
    await git(["merge", "--abort"], { cwd, check: false });
  }

  /**
   * Take symbolic links out of the space, in a commit of its own: git can
   * hold them, and one could name a file outside the space (another
   * person's Private page). Docs keeps pages, folders and files only. True
   * when it removed any.
   */
  private async dropLinks(space: string): Promise<boolean> {
    const cwd = this.workDir(space);
    const { stdout } = await git(["ls-files", "-s", "-z"], { cwd });
    const links = stdout
      .split("\0")
      .filter((entry) => entry.startsWith("120000 "))
      .map((entry) => entry.slice(entry.indexOf("\t") + 1));
    if (!links.length) return false;
    await git(["rm", "-q", "-f", "--", ...links], { cwd });
    await git(
      ["commit", "-q", "-m", "Remove links, which Docs does not keep"],
      {
        cwd,
        env: authorEnv(),
      },
    );
    await markOurs(cwd);
    return true;
  }

  /**
   * The checkout's file for `path`, refused when it, or a folder on the
   * way to it, is a symbolic link: reading or writing through one could
   * leave the space.
   */
  private async plain(space: string, path: string): Promise<string> {
    let at = this.workDir(space);
    for (const part of path.split("/")) {
      at = join(at, part);
      const info = await lstat(at).catch(() => null);
      if (!info) break;
      if (info.isSymbolicLink()) throw new DocsError("Not found.", 404);
    }
    return this.abs(space, path);
  }

  /** Saves that were written but not yet committed when the process
   *  stopped (commits are batched) go into history on the next start. */
  private async commitLeftovers(space: string): Promise<void> {
    const work = this.workDir(space);
    const status = await git(["status", "--porcelain"], { cwd: work });
    if (!status.stdout.trim()) return;
    await git(["add", "-A"], { cwd: work });
    // Only the index may have been behind (a move committed beside it):
    // then there is nothing to commit, just a commit to offer.
    const staged = await git(["diff", "--cached", "--quiet"], {
      cwd: work,
      check: false,
    });
    if (staged.code !== 0) {
      await git(["commit", "-q", "-m", "Save changes from before a restart"], {
        cwd: work,
        env: authorEnv(),
      });
      await markOurs(work);
    }
    await git(["push", "-q", "origin", "main"], { cwd: work, check: false });
  }

  // -------------------------------------------------------------------------
  // Index

  private async indexPage(
    space: string,
    path: string,
  ): Promise<IndexedPage | null> {
    let source: string;
    let mtime: number;
    try {
      const file = await this.plain(space, path);
      const [text, info] = await Promise.all([
        readFile(file, "utf8"),
        stat(file),
      ]);
      source = text;
      mtime = info.mtimeMs;
    } catch {
      return null;
    }
    return this.indexFromSource(path, source, mtime);
  }

  private indexFromSource(
    path: string,
    source: string,
    mtime: number,
  ): IndexedPage {
    const page = loadMarkdown(source);
    const links = new Set<string>();
    const wikiTargets = new Set<string>();
    walkLinks(page.doc, (kind, value) => {
      if (kind === "wiki") {
        if (!isImagePath(value)) wikiTargets.add(splitWikiTarget(value));
        return;
      }
      if (kind !== "link") return;
      const resolved = resolveLink(path, value);
      if (resolved && isPagePath(resolved)) links.add(resolved);
    });
    return {
      path,
      title: pageTitle(path),
      icon: frontmatterValue(page.frontmatter, "icon"),
      updatedAt: Math.round(mtime),
      links: [...links],
      wikiTargets: [...wikiTargets],
      text: plainText(page.doc).slice(0, TEXT_LIMIT),
    };
  }

  private async scan(space: string): Promise<Map<string, IndexedPage>> {
    const index = new Map<string, IndexedPage>();
    const root = this.workDir(space);
    const walk = async (dir: string, rel: string) => {
      let entries;
      try {
        entries = await readdir(dir, { withFileTypes: true });
      } catch {
        return;
      }
      for (const entry of entries) {
        if (entry.name.startsWith(".")) continue;
        const childRel = joinPath(rel, entry.name);
        if (entry.isDirectory()) await walk(join(dir, entry.name), childRel);
        else if (entry.isFile() && isPagePath(entry.name)) {
          const page = await this.indexPage(space, childRel);
          if (page) index.set(childRel, page);
        }
      }
    };
    await walk(root, "");
    return index;
  }

  private async index(space: string): Promise<Map<string, IndexedPage>> {
    await this.ensureSpace(space);
    await this.maybeSync(space);
    const state = this.state(space);
    if (state.index) return state.index;
    state.indexing ??= this.scan(space).then((index) => {
      state.index = index;
      state.indexing = null;
      return index;
    });
    return state.indexing;
  }

  private async reindex(space: string, path: string) {
    const state = this.state(space);
    if (!state.index) return;
    const page = await this.indexPage(space, path);
    if (page) state.index.set(path, page);
    else state.index.delete(path);
  }

  /**
   * Wiki resolution before and after `renames`: the index as it is, and
   * `moving` pages at their new paths beside `staying` ones (the other
   * space's pages, for a move into it).
   */
  private wikiResolution(
    before: ReadonlyMap<string, unknown>,
    renames: Map<string, string>,
    moving: Iterable<string>,
    staying: Iterable<string> = [],
  ): WikiResolution {
    const after = new Map<string, true>();
    for (const path of staying) after.set(path, true);
    for (const path of moving) after.set(renames.get(path) ?? path, true);
    return {
      before: (target, from) => this.resolveWiki(before, target, from),
      after: (target, from) => this.resolveWiki(after, target, from),
      exists: (path) => after.has(path),
    };
  }

  /** Obsidian's resolution: an exact path, else the shortest page by name. */
  resolveWiki(
    index: ReadonlyMap<string, unknown>,
    target: string,
    from?: string,
  ): string | null {
    const clean = splitWikiTarget(target);
    if (!clean) return null;
    if (clean.startsWith("/")) {
      // `[[/Product/Roadmap]]` names a path from the space's root, with no
      // sibling or name lookup, so it cannot find another page.
      const rooted = clean.replace(/^\/+/, "");
      const exact = isPagePath(rooted) ? rooted : `${rooted}.md`;
      if (index.has(exact)) return exact;
      const lowerExact = exact.toLowerCase();
      for (const path of index.keys())
        if (path.toLowerCase() === lowerExact) return path;
      return null;
    }
    const withExt = isPagePath(clean) ? clean : `${clean}.md`;
    const lower = withExt.toLowerCase();
    if (from) {
      const sibling = joinPath(dirname(from), withExt);
      if (index.has(sibling)) return sibling;
    }
    let best: string | null = null;
    for (const path of index.keys()) {
      const candidate = path.toLowerCase();
      if (candidate === lower || candidate.endsWith(`/${lower}`)) {
        if (!best || path.length < best.length) best = path;
      }
    }
    return best;
  }

  // -------------------------------------------------------------------------
  // Reads

  async tree(space: string): Promise<DocsTreeEntry[]> {
    const index = await this.index(space);
    const folders = new Set<string>();
    for (const path of index.keys()) {
      let dir = dirname(path);
      while (dir) {
        folders.add(dir);
        dir = dirname(dir);
      }
    }
    // Empty folders count too: walk directories once.
    const root = this.workDir(space);
    const walkDirs = async (dir: string, rel: string) => {
      let entries;
      try {
        entries = await readdir(dir, { withFileTypes: true });
      } catch {
        return;
      }
      for (const entry of entries) {
        if (!entry.isDirectory() || entry.name.startsWith(".")) continue;
        const childRel = joinPath(rel, entry.name);
        folders.add(childRel);
        await walkDirs(join(dir, entry.name), childRel);
      }
    };
    await walkDirs(root, "");
    const entries: DocsTreeEntry[] = [];
    for (const page of index.values())
      entries.push({
        type: "page",
        path: page.path,
        title: page.title,
        icon: page.icon,
        updatedAt: page.updatedAt,
      });
    for (const folder of folders) {
      // A folder that belongs to a page is that page's children, not a row.
      if (index.has(`${folder}.md`)) continue;
      // A folder holding only attachments is not shown.
      const hasPages = [...index.keys()].some((p) =>
        p.startsWith(`${folder}/`),
      );
      const isEmpty = !(await readdir(this.abs(space, folder)).then(
        (list) => list.some((name) => !name.startsWith(".")),
        () => false,
      ));
      if (!hasPages && !isEmpty) continue;
      entries.push({
        type: "folder",
        path: folder,
        title: basename(folder),
        icon: null,
        updatedAt: 0,
      });
    }
    return entries.sort((a, b) => a.path.localeCompare(b.path));
  }

  async read(
    space: string,
    path: string,
    /** Also say which commit holds the page (`version`), for a writer
     *  that will send its text back: `writePage` then knows the page it
     *  read from one that later took its path. */
    pinned = false,
  ): Promise<DocsPage> {
    const clean = normalizeDocPath(path);
    if (!isPagePath(clean)) throw new DocsError("Not a page.");
    await this.ensureSpace(space);
    await this.maybeSync(space);
    await this.hooks.flushOpen?.(space, clean, pinned);
    const load = async () => {
      try {
        const file = await this.plain(space, clean);
        return await Promise.all([
          readFile(file, "utf8"),
          stat(file).then((s) => Math.round(s.mtimeMs)),
        ]);
      } catch {
        throw new DocsError("Page not found.", 404);
      }
    };
    let version: string | undefined;
    let loaded = pinned ? null : await load();
    // The commit named must hold the page just as it is returned, so the
    // page is read with nothing of it waiting to be committed. A save can
    // slip in between the commit and the read; then it goes round again.
    for (let tries = 0; loaded === null; tries++) {
      await this.flushCommits(space);
      [loaded, version] = await this.exclusive(space, async () => {
        const file = await load();
        const head = await this.head(space);
        const waiting = await git(["status", "--porcelain", "--", clean], {
          cwd: this.workDir(space),
        });
        const held = !waiting.stdout && (await this.fileAt(space, head, clean));
        if (!held && tries < 3) return [null, undefined];
        return [file, held ? head : undefined];
      });
    }
    const [markdown, updatedAt] = loaded;
    return {
      space,
      path: clean,
      title: pageTitle(clean),
      markdown,
      sha: sha(markdown),
      updatedAt,
      ...(version ? { version } : {}),
    };
  }

  /** The current file, or null when it does not exist. */
  async readSource(space: string, path: string): Promise<string | null> {
    await this.ensureSpace(space);
    return this.plain(space, normalizeDocPath(path))
      .then((file) => readFile(file, "utf8"))
      .catch(() => null);
  }

  async readFile(
    space: string,
    path: string,
  ): Promise<{ bytes: Uint8Array; path: string } | null> {
    await this.ensureSpace(space);
    let clean = normalizeDocPath(path);
    const bytesOf = (file: string) =>
      this.plain(space, file)
        .then((plain) => readFile(plain))
        .catch(() => null);
    let bytes = await bytesOf(clean);
    if (!bytes && !clean.includes("/")) {
      // `![[name.png]]` names a file anywhere in the vault.
      const found = await this.findFileByName(space, clean);
      if (found) {
        clean = found;
        bytes = await bytesOf(clean);
      }
    }
    return bytes ? { bytes: new Uint8Array(bytes), path: clean } : null;
  }

  private async findFileByName(
    space: string,
    name: string,
  ): Promise<string | null> {
    const lower = name.toLowerCase();
    const walk = async (dir: string, rel: string): Promise<string | null> => {
      let entries;
      try {
        entries = await readdir(dir, { withFileTypes: true });
      } catch {
        return null;
      }
      for (const entry of entries) {
        if (entry.name.startsWith(".")) continue;
        const childRel = joinPath(rel, entry.name);
        if (entry.isFile() && entry.name.toLowerCase() === lower)
          return childRel;
      }
      for (const entry of entries) {
        if (!entry.isDirectory() || entry.name.startsWith(".")) continue;
        const found = await walk(
          join(dir, entry.name),
          joinPath(rel, entry.name),
        );
        if (found) return found;
      }
      return null;
    };
    return walk(this.workDir(space), "");
  }

  async search(
    spaces: string[],
    query: string,
    limit = 30,
  ): Promise<DocsSearchHit[]> {
    const q = query.trim().toLowerCase();
    const hits: Array<DocsSearchHit & { score: number }> = [];
    for (const space of spaces) {
      const index = await this.index(space);
      for (const page of index.values()) {
        const title = page.title.toLowerCase();
        const path = page.path.toLowerCase();
        let score = 0;
        if (!q) score = page.updatedAt / 1e13;
        else if (title === q) score = 100;
        else if (title.startsWith(q)) score = 60;
        else if (title.includes(q)) score = 40;
        else if (path.includes(q)) score = 20;
        let snippet: string | null = null;
        if (q) {
          const at = page.text.toLowerCase().indexOf(q);
          if (at >= 0) {
            score += 10;
            const start = Math.max(0, at - 40);
            snippet =
              (start > 0 ? "…" : "") +
              page.text
                .slice(start, at + q.length + 80)
                .replace(/\s+/g, " ")
                .trim();
          }
        }
        if (score > 0)
          hits.push({
            space,
            path: page.path,
            title: page.title,
            icon: page.icon,
            snippet,
            updatedAt: page.updatedAt,
            score,
          });
      }
    }
    return hits
      .sort((a, b) => b.score - a.score || b.updatedAt - a.updatedAt)
      .slice(0, limit)
      .map(({ score: _score, ...hit }) => hit);
  }

  async backlinks(space: string, path: string): Promise<DocsSearchHit[]> {
    const clean = normalizeDocPath(path);
    const index = await this.index(space);
    const out: DocsSearchHit[] = [];
    for (const page of index.values()) {
      if (page.path === clean) continue;
      const linked =
        page.links.includes(clean) ||
        page.wikiTargets.some(
          (target) => this.resolveWiki(index, target, page.path) === clean,
        );
      if (!linked) continue;
      const title = pageTitle(clean).toLowerCase();
      const at = page.text.toLowerCase().indexOf(title);
      out.push({
        space,
        path: page.path,
        title: page.title,
        icon: page.icon,
        snippet:
          at >= 0
            ? page.text
                .slice(Math.max(0, at - 40), at + 100)
                .replace(/\s+/g, " ")
                .trim()
            : null,
        updatedAt: page.updatedAt,
      });
    }
    return out.sort((a, b) => b.updatedAt - a.updatedAt);
  }

  /** Resolve a wiki target for the editor: the page it opens, if any. */
  async resolve(
    space: string,
    target: string,
    from?: string,
  ): Promise<string | null> {
    const index = await this.index(space);
    return this.resolveWiki(index, target, from);
  }

  /**
   * A page's versions, newest first. Only its own: git's history of a
   * path runs on into whatever was at that path before (a page that was
   * moved away, with another put in its place), and those are versions of
   * another page.
   */
  async history(space: string, path: string): Promise<DocsHistoryEntry[]> {
    const clean = normalizeDocPath(path);
    await this.ensureSpace(space);
    const { stdout } = await git(
      [
        "log",
        ...FOLLOW_FILE,
        "-n",
        "100",
        "--name-only",
        "--format=%x1e%H%x1f%an%x1f%ae%x1f%at%x1f%s%x1f",
        "--",
        clean,
      ],
      { cwd: this.workDir(space), check: false },
    );
    const entries = stdout
      .split("\x1e")
      .filter((record) => record.trim())
      .map((record) => {
        const [commit, name, email, at, subject, file] = record.split("\x1f");
        return {
          entry: {
            sha: commit,
            author: { name, email },
            at: Number(at) * 1000,
            message: subject,
          },
          // What the file was called in that commit.
          file: file?.trim() || clean,
        };
      });
    // The page's own versions are the newest ones, up to where the path
    // held another page: find where that is.
    const own = (index: number) =>
      this.isVersionOf(
        space,
        clean,
        entries[index].file,
        entries[index].entry.sha,
      );
    let end = entries.length;
    if (end && !(await own(end - 1))) {
      let from = 0;
      end -= 1;
      while (from < end) {
        const middle = (from + end) >> 1;
        if (await own(middle)) from = middle + 1;
        else end = middle;
      }
    }
    return entries.slice(0, end).map(({ entry }) => entry);
  }

  /** Whether `file` in commit `rev` is the page now at `path`: followed
   *  forward commit by commit, through the trash and back if it went
   *  there, it is still that page. */
  private async isVersionOf(
    space: string,
    path: string,
    file: string,
    rev: string,
  ): Promise<boolean> {
    return (await this.follow(space, file, rev, "HEAD", true)) === path;
  }

  /** The text of the page at `path` as it was in commit `rev`. */
  async version(space: string, path: string, rev: string): Promise<string> {
    if (!/^[0-9a-f]{7,40}$/.test(rev)) throw new DocsError("Bad revision.");
    const clean = normalizeDocPath(path);
    await this.ensureSpace(space);
    const cwd = this.workDir(space);
    // The file may have had another name at that revision.
    const { stdout: names } = await git(
      ["log", ...FOLLOW_FILE, "--name-only", "--format=%H", "--", clean],
      { cwd, check: false },
    );
    let name = clean;
    const lines = names
      .split("\n")
      .map((l) => l.trim())
      .filter(Boolean);
    for (let i = 0; i < lines.length; i++) {
      if (lines[i] === rev || lines[i].startsWith(rev)) {
        if (lines[i + 1] && !/^[0-9a-f]{40}$/.test(lines[i + 1]))
          name = lines[i + 1];
        break;
      }
    }
    // Only the page's own history: a commit taken back out of it (a move
    // that never reached the space) is not a version.
    const reachable = await git(["merge-base", "--is-ancestor", rev, "HEAD"], {
      cwd,
      check: false,
    });
    if (reachable.code !== 0) throw new DocsError("Version not found.", 404);
    // Nor is what another page had at this path before this one.
    if (!(await this.isVersionOf(space, clean, name, rev)))
      throw new DocsError("Version not found.", 404);
    const result = await git(["show", `${rev}:${name}`], { cwd, check: false });
    if (result.code !== 0) throw new DocsError("Version not found.", 404);
    return result.stdout;
  }

  async activity(space: string, limit = 40): Promise<DocsActivity[]> {
    await this.ensureSpace(space);
    const { stdout } = await git(
      [
        "log",
        "-n",
        String(limit),
        "--name-only",
        "--format=%x1e%H%x1f%an%x1f%ae%x1f%at",
      ],
      { cwd: this.workDir(space), check: false },
    );
    const index = await this.index(space);
    const seen = new Set<string>();
    const out: DocsActivity[] = [];
    for (const record of stdout.split("\x1e")) {
      const [head, ...files] = record.trim().split("\n");
      if (!head) continue;
      const [commit, name, email, at] = head.split("\x1f");
      for (const file of files.map((f) => f.trim()).filter(Boolean)) {
        if (!isPagePath(file) || seen.has(file) || !index.has(file)) continue;
        seen.add(file);
        const page = index.get(file)!;
        out.push({
          space,
          path: file,
          title: page.title,
          icon: page.icon,
          sha: commit,
          author: { name, email },
          at: Number(at) * 1000,
        });
      }
    }
    return out;
  }

  async trash(space: string): Promise<DocsTrashEntry[]> {
    await this.ensureSpace(space);
    const root = this.abs(space, TRASH_DIR);
    const out: DocsTrashEntry[] = [];
    const walk = async (dir: string, rel: string) => {
      let entries;
      try {
        entries = await readdir(dir, { withFileTypes: true });
      } catch {
        return;
      }
      for (const entry of entries) {
        const childRel = joinPath(rel, entry.name);
        if (entry.isDirectory()) await walk(join(dir, entry.name), childRel);
        else if (isPagePath(entry.name)) {
          const info = await stat(join(dir, entry.name)).catch(() => null);
          out.push({
            path: childRel,
            title: pageTitle(childRel),
            deletedAt: Math.round(info?.mtimeMs ?? 0),
          });
        }
      }
    };
    await walk(root, "");
    // A deleted page's subpages went with it: list only the page.
    const paths = new Set(out.map((entry) => entry.path));
    return out
      .filter((entry) => {
        for (let dir = dirname(entry.path); dir; dir = dirname(dir))
          if (paths.has(`${dir}.md`)) return false;
        return true;
      })
      .sort((a, b) => b.deletedAt - a.deletedAt);
  }

  // -------------------------------------------------------------------------
  // Writes

  private async writeAtomic(file: string, content: string | Uint8Array) {
    await mkdir(dirname(file) || "/", { recursive: true });
    const tmp = `${file}.${process.pid}.${Date.now()}.tmp`;
    await writeFile(tmp, content);
    await rename(tmp, file);
  }

  private async exists(space: string, path: string): Promise<boolean> {
    return stat(this.abs(space, path)).then(
      () => true,
      () => false,
    );
  }

  /**
   * The first free path like `wanted`, for a page, a folder or a file. A
   * page and its folder are one name: `Plan.md` is free only while `Plan/`
   * is too, and a folder `Release.v2` only while `Release.v2.md` is, so a
   * move never lands a page on someone else's subpages (or a folder under
   * someone else's page) or half-lands when the second rename fails.
   */
  private async uniquePath(
    space: string,
    wanted: string,
    kind: "page" | "folder" | "file",
  ): Promise<string> {
    const ext =
      kind === "page"
        ? ".md"
        : kind === "file"
          ? (/\.[^./]+$/.exec(wanted)?.[0] ?? "")
          : "";
    const stem = ext ? wanted.slice(0, -ext.length) : wanted;
    const anyExists = async (paths: string[]) => {
      for (const path of paths) if (await this.exists(space, path)) return true;
      return false;
    };
    const taken = async (candidate: string) =>
      (await this.exists(space, candidate)) ||
      // A page is its name in every extension spelling, plus its folder.
      (kind === "page" &&
        ((await anyExists(pageSpellings(pageFolder(candidate)))) ||
          (await this.exists(space, pageFolder(candidate))))) ||
      // A folder or file takes the slot a page's folder needs:
      // `Plan/diagram.png` is the folder of `Plan/diagram.png.md`.
      (kind !== "page" && (await anyExists(pageSpellings(candidate))));
    let candidate = wanted;
    for (let n = 1; await taken(candidate); n++)
      candidate = `${stem} ${n + 1}${ext}`;
    return candidate;
  }

  /**
   * Run a move or delete over the pages `members` lists, with their rooms
   * fenced. The task calls `confirm` once it holds the space's lock: it
   * lists the pages again, and if one appeared meanwhile (a subpage added
   * while the task waited for the lock) the task stops, the fence widens
   * to it and the task runs again, so no page moves with an editor left
   * behind on its old path.
   */
  private async fenced<T>(
    space: string,
    members: () => Promise<string[]>,
    task: (fence: {
      /** Hold new editors off paths the task is about to create. */
      reserve: (space: string, paths: string[]) => void;
      /** Under the lock: the pages now, all of them fenced. */
      confirm: () => Promise<string[]>;
    }) => Promise<T>,
    after: (result: T) => void | Promise<void>,
  ): Promise<T> {
    for (let attempt = 0; ; attempt++) {
      const paths = await members();
      const fencedSet = new Set(paths);
      const releases = [(await this.hooks.fence?.(space, paths)) ?? (() => {})];
      const reserve = (at: string, created: string[]) => {
        const release = this.hooks.reserve?.(at, created);
        if (release) releases.push(release);
      };
      const confirm = async () => {
        const now = await members();
        if (now.every((p) => fencedSet.has(p))) return now;
        if (attempt < FENCE_RETRIES) throw new FenceGrew();
        // Never move or delete a page whose editor is not fenced: its
        // saves would go to a path that is gone. Nothing changed yet.
        throw new DocsError(
          "Pages are being added here right now. Try again.",
          409,
        );
      };
      try {
        const result = await task({ reserve, confirm });
        await after(result);
        return result;
      } catch (error) {
        if (!(error instanceof FenceGrew)) throw error;
      } finally {
        for (const release of releases) release();
      }
    }
  }

  /** A page or folder's pages on disk: the page itself and every page in
   *  its folder, at any depth. */
  private async subtreePages(space: string, path: string): Promise<string[]> {
    const folder = isPagePath(path) ? pageFolder(path) : path;
    const pages: string[] = [];
    if (isPagePath(path) && (await this.exists(space, path))) pages.push(path);
    const entries = await readdir(this.abs(space, folder), {
      recursive: true,
    }).catch(() => []);
    for (const entry of entries) {
      const rel = joinPath(folder, String(entry).split(sep).join("/"));
      if (rel.split("/").some((part) => part.startsWith("."))) continue;
      if (isPagePath(rel)) pages.push(rel);
    }
    return pages.sort();
  }

  /**
   * Commit a change already made on disk, without failing it: a push that
   * fails leaves the commit for the next sync to push, and a commit that
   * fails is tried again later. The disk is what editors follow, so an
   * operation that moved files must finish its room changes either way.
   */
  private async commitSettled(
    space: string,
    message: string,
    author?: DocsAuthor,
    renames?: ReadonlyMap<string, string>,
  ) {
    const state = this.state(space);
    // The push may have to merge what someone pushed first. Editors of a
    // page this commit moves hear of the move only after it, so what the
    // merge changes at the new path goes to them at the old one.
    if (renames)
      state.moving = new Map([...renames].map(([from, to]) => [to, from]));
    try {
      await this.commitNow(space, message, author);
    } catch (error) {
      // Either the commit or only its push failed; the batch commit picks
      // up both, and keeps trying until they go through.
      console.warn(`[docs] commit failed for ${space}, retrying:`, error);
      await this.retryFailed(space, author ? [author] : []);
    } finally {
      state.moving = null;
    }
  }

  /**
   * Rename a page and then its folder, putting the page back if the folder
   * cannot follow, so a failure never splits them.
   */
  private async renamePage(space: string, from: string, to: string) {
    await mkdir(dirname(this.abs(space, to)), { recursive: true });
    await rename(this.abs(space, from), this.abs(space, to));
    if (!isPagePath(from) || !(await this.exists(space, pageFolder(from))))
      return;
    try {
      await rename(
        this.abs(space, pageFolder(from)),
        this.abs(space, pageFolder(to)),
      );
    } catch (error) {
      await rename(this.abs(space, to), this.abs(space, from));
      throw error;
    }
  }

  /**
   * Write a page from the editor's live room. Committed in batches: a burst
   * of edits by the same people becomes one commit.
   */
  async savePage(
    space: string,
    /** Where the page is, read once the save holds the space's lock: a
     *  merge or move that ran first may have moved the page, or ended it
     *  (null), and the save follows that, not where it was queued. */
    page: () => string | null,
    markdown: string,
    authors: DocsAuthor[],
    /** The file as the room last saw it. A file changed since then (a
     *  merge, or a write from outside the room on its way to it) is merged
     *  with `markdown`, not overwritten. */
    base?: string | null,
  ): Promise<string | null> {
    await this.ensureSpace(space);
    const written = await this.exclusive(space, async () => {
      const at = page();
      if (at === null) return null;
      const clean = normalizeDocPath(at);
      if (!isPagePath(clean)) throw new DocsError("Not a page.");
      await this.plain(space, clean);
      // A room saves the page it opened; once that moved or went to the
      // trash, writing would bring the old path back.
      if (!(await this.exists(space, clean)))
        throw new DocsError("Page moved or deleted.", 404);
      let next = markdown;
      if (base != null) {
        const current = await readFile(this.abs(space, clean), "utf8");
        if (current !== base) next = merge3(base, current, markdown).text;
      }
      await this.writeAtomic(this.abs(space, clean), next);
      await this.reindex(space, clean);
      // Still under the lock: whoever commits this file next finds its
      // authors waiting with it.
      this.scheduleCommit(space, authors);
      return next;
    });
    return written;
  }

  /**
   * Write a page from outside its room (an API write, a restore, a link
   * update). A live room picks the change up.
   */
  async writePage(
    space: string,
    path: string,
    markdown: string,
    author?: DocsAuthor,
    message?: string,
    /** The page as the writer read it. Edits made since then are merged
     *  in, not overwritten; a write that changes the same lines fails. */
    base?: string,
    /** The commit the writer read it in (`read` with `pinned`). The write
     *  fails when the page it read is no longer the one at `path`; with
     *  no `base`, the page's text in that commit is the base. */
    readAt?: string,
  ): Promise<DocsPage> {
    await this.flushCommits(space);
    const clean = normalizeDocPath(path);
    if (!isPagePath(clean)) throw new DocsError("Not a page.");
    await this.ensureSpace(space);
    const title = message ?? `Update ${pageTitle(clean)}`;
    // A writer that read the page first: its write is checked against
    // what happened to the page since.
    if (base !== undefined || readAt !== undefined) {
      // What was typed must be in the file the write is checked against,
      // or it would not count as a change made since. The page's editors
      // are held from here until the write is published: an edit that
      // arrived while their save was under way would be in neither.
      const release = await this.hooks.fence?.(space, [clean]);
      try {
        await this.hooks.flushOpen?.(space, clean, true);
        return await this.exclusive(space, () =>
          this.writeAfterRead(space, clean, markdown, title, author, {
            base,
            readAt,
          }),
        );
      } finally {
        release?.();
      }
    }
    return this.mutate(space, async () => {
      const current = await readFile(
        await this.plain(space, clean),
        "utf8",
      ).catch((error: unknown) => {
        if (error instanceof DocsError) throw error;
        return null;
      });
      // A new page at an exact path would adopt a plain folder of that
      // name as its subpages, or share one with a page spelled `.MD`.
      if (!(await this.exists(space, clean))) {
        if (await this.exists(space, pageFolder(clean)))
          throw new DocsError("A folder already has this name.", 409);
        for (const other of pageSpellings(pageFolder(clean)))
          if (other !== clean && (await this.exists(space, other)))
            throw new DocsError("A page already has this name.", 409);
      }
      await this.writeAtomic(this.abs(space, clean), markdown);
      await this.reindex(space, clean);
      // An open page takes the write before the commit can merge someone
      // else's push on top of it: it then hears of that merge against this
      // file, and its copy of the file ends as the one on disk.
      this.hooks.onExternalWrite?.(space, clean, markdown, current);
      await this.commitNow(space, title, author);
      return this.pageAt(space, clean);
    });
  }

  /**
   * Make a page at an exact path, for a writer that has not read what is
   * there: the write fails when anything is. Whether the path is free is
   * decided with the write, against everything pushed so far, so a page
   * someone made there a moment ago is never replaced.
   */
  async createAt(
    space: string,
    path: string,
    markdown: string,
    author?: DocsAuthor,
    message?: string,
  ): Promise<DocsPage> {
    await this.flushCommits(space);
    const clean = normalizeDocPath(path);
    if (!isPagePath(clean)) throw new DocsError("Not a page.");
    await this.ensureSpace(space);
    return this.exclusive(space, () =>
      this.writeAfterRead(
        space,
        clean,
        markdown,
        message ?? `Create ${pageTitle(clean)}`,
        author,
        "new",
      ),
    );
  }

  /**
   * Make an earlier version of a page its text again. `rev` picks the
   * text; `readAt`, a commit that held the page as the person restoring
   * saw it, says which page. It fails when that page is no longer the one
   * at `path` (moved, deleted, or replaced by another): the old text is
   * never written into another page, nor made into a new one.
   */
  async restoreVersion(
    space: string,
    path: string,
    rev: string,
    readAt: string,
    author?: DocsAuthor,
  ): Promise<DocsPage> {
    for (const commit of [rev, readAt])
      if (!/^[0-9a-f]{7,40}$/.test(commit))
        throw new DocsError("Bad revision.");
    await this.flushCommits(space);
    const clean = normalizeDocPath(path);
    if (!isPagePath(clean)) throw new DocsError("Not a page.");
    await this.ensureSpace(space);
    // Held like any write made after a read: what is typed meanwhile is
    // saved first (it stays in the page's history) and applied after.
    const release = await this.hooks.fence?.(space, [clean]);
    try {
      await this.hooks.flushOpen?.(space, clean, true);
      return await this.exclusive(space, () =>
        this.writeAfterRead(
          space,
          clean,
          "",
          `Restore an earlier version of ${pageTitle(clean)}`,
          author,
          { readAt, restore: rev },
        ),
      );
    } finally {
      release?.();
    }
  }

  /**
   * Write a page for a writer that read it first (inside `exclusive`).
   *
   * The write is checked against everything pushed so far, not only what
   * this checkout had taken: the page must still be the one read, and
   * what changed in it since is merged in, or the write fails where both
   * changed the same lines. It is then built as a commit beside the
   * checkout and offered to the shared repository. The checkout and open
   * editors get it only once it is accepted. When another push gets in
   * first, nothing of the write is left behind, and it is checked and
   * merged again from the start against that push: a failed or abandoned
   * write is never there for a later sync to merge unchecked.
   */
  private async writeAfterRead(
    space: string,
    path: string,
    markdown: string,
    message: string,
    author: DocsAuthor | undefined,
    /** What the writer read, or "new" for a page that must not exist.
     *  With `restore`, the page's text at that revision is written whole
     *  in place of `markdown`, once the page is known to be the one read. */
    read: { base?: string; readAt?: string; restore?: string } | "new",
  ): Promise<DocsPage> {
    const gone = () =>
      new DocsError(
        "The page you read was moved, deleted or replaced. Read the path again before writing to it.",
        409,
      );
    for (let tries = 0; ; tries++) {
      await this.commitWaiting(space);
      await this.takeRemote(space);
      const current = await this.plain(space, path)
        .then((file) => readFile(file, "utf8"))
        .catch((error: unknown) => {
          if (error instanceof DocsError) throw error;
          return null;
        });
      let written = markdown;
      if (read === "new") {
        await this.mustBeFree(space, path);
      } else {
        // If the page moved or was deleted, writing would make a new page
        // at its old path; if another took the path, it would be written
        // over.
        const where =
          read.readAt !== undefined
            ? await this.follow(
                space,
                path,
                read.readAt,
                "HEAD",
                // A restore names the page by its history, which runs on
                // through the trash and back.
                read.restore !== undefined,
              )
            : current === null
              ? null
              : path;
        if (current === null || where !== path) {
          // In the trash (a restore follows it there) is gone as well.
          if (where === null || where === path || !isEditablePagePath(where))
            throw gone();
          if (!(await this.exists(space, where))) throw gone();
          throw new DocsError(
            `The page you read moved to ${where}. Read it there and write to that path.`,
            409,
          );
        }
        if (read.restore !== undefined) {
          written = await this.version(space, path, read.restore);
        } else {
          const from =
            read.base ??
            (read.readAt === undefined
              ? undefined
              : await this.textAt(space, read.readAt, path));
          if (from === undefined || from === null) throw gone();
          if (current !== from) {
            const merged = merge3(from, current, markdown);
            if (merged.conflicts)
              throw new DocsError(
                "The page changed where you edited it since you read it. Read it again and reapply your change.",
                409,
              );
            written = merged.text;
          }
        }
        if (written === current) return this.pageAt(space, path);
      }
      const stage = await this.openStage(space);
      try {
        await mkdir(dirname(stage.abs(path)), { recursive: true });
        await writeFile(stage.abs(path), written);
        if (!(await stage.commit([path], message, author)))
          return await this.pageAt(space, path);
        const accepted = await stage.push().then(
          () => true,
          () => false,
        );
        if (accepted) {
          // The write is published, whatever happens next, and the space
          // owes the shared repository a catch-up until it is installed.
          try {
            await markOurs(this.workDir(space), stage.tip());
            await stage.install();
            this.hooks.onExternalWrite?.(space, path, written, current);
          } catch (error) {
            // Taking it the ordinary way also tells the open editors.
            console.warn(`[docs] installing a write to ${path} failed:`, error);
            await this.catchUp(space).catch(() => {});
          }
          return {
            space,
            path,
            title: pageTitle(path),
            markdown: written,
            sha: sha(written),
            updatedAt: Date.now(),
            version: stage.tip(),
          };
        }
      } finally {
        await stage.close();
      }
      // Someone pushed in between: round again, against what they pushed.
      if (tries >= PUBLISH_TRIES)
        throw new DocsError(
          "The page could not be published just now. Try the write again.",
          503,
        );
    }
  }

  /**
   * Fail unless a new page can be made at `path` (inside `exclusive`):
   * nothing is there, no plain folder has its name (the page would adopt
   * it as its subpages) and no page is spelled the same but for `.MD`.
   */
  private async mustBeFree(space: string, path: string): Promise<void> {
    if (await this.exists(space, path))
      throw new DocsError(
        "A page is already at this path. Read it before you write to it.",
        409,
      );
    if (await this.exists(space, pageFolder(path)))
      throw new DocsError("A folder already has this name.", 409);
    for (const other of pageSpellings(pageFolder(path)))
      if (other !== path && (await this.exists(space, other)))
        throw new DocsError("A page already has this name.", 409);
  }

  /** The page at `path` as the checkout's commit holds it, with that
   *  commit as its version (inside `exclusive`, with nothing waiting to
   *  be committed): what a writer is told it wrote. */
  private async pageAt(space: string, path: string): Promise<DocsPage> {
    const file = await this.plain(space, path);
    const [markdown, updatedAt, version] = await Promise.all([
      readFile(file, "utf8"),
      stat(file).then((s) => Math.round(s.mtimeMs)),
      this.head(space),
    ]);
    return {
      space,
      path,
      title: pageTitle(path),
      markdown,
      sha: sha(markdown),
      updatedAt,
      version,
    };
  }

  /** The text of the regular file `commit` holds at `path`, if any. */
  private async textAt(
    space: string,
    commit: string,
    path: string,
  ): Promise<string | null> {
    if (!(await this.fileAt(space, commit, path))) return null;
    const shown = await git(["show", `${commit}:${path}`], {
      cwd: this.workDir(space),
      check: false,
    });
    return shown.code === 0 ? shown.stdout : null;
  }

  /** The checkout's current commit (inside `exclusive`). */
  private async head(space: string): Promise<string> {
    const { stdout } = await git(["rev-parse", "HEAD"], {
      cwd: this.workDir(space),
    });
    return stdout.trim();
  }

  /**
   * Where the page that was at `path` in commit `version` is now: followed
   * through every later rename and move on the checkout's history, or null
   * once it went to the trash, left the space or was deleted, or when a
   * commit left it unclear which file it became. A page made later at the
   * same path is a different page and never matches.
   */
  async locate(
    space: string,
    path: string,
    version: string,
  ): Promise<string | null> {
    if (!/^[0-9a-f]{7,64}$/.test(version))
      throw new DocsError("Not a page version.");
    let current = normalizeDocPath(path);
    if (!isPagePath(current)) throw new DocsError("Not a page.");
    await this.ensureSpace(space);
    // A move whose commit is still pending is on disk, not in history yet.
    await this.flushCommits(space);
    const found = await this.follow(space, current, version, "HEAD");
    if (found === null) return null;
    current = found;
    if (current === TRASH_DIR || current.startsWith(`${TRASH_DIR}/`))
      return null;
    return (await this.exists(space, current)) ? current : null;
  }

  /**
   * Where the page at `path` in commit `from` is in commit `to`, read
   * commit by commit with renames followed; null once a commit deleted it
   * or left it unclear which file it became. A later file at the same
   * path, or one that matches it, is another page.
   */
  private async follow(
    space: string,
    path: string,
    from: string,
    to: string,
    /** Keep following a page moved to the trash, for when it was put
     *  back: its versions from before are still its own. Editors and
     *  writers are not taken along (a trashed page has ended for them). */
    throughTrash = false,
  ): Promise<string | null> {
    const cwd = this.workDir(space);
    const start = (
      await git(["rev-parse", "-q", "--verify", `${from}^{commit}`], {
        cwd,
        check: false,
      })
    ).stdout.trim();
    if (!start || !(await this.fileAt(space, start, path))) return null;
    const commits = await this.line(space, start, to);
    if (!commits.length) return path;
    // The page's path on this line; undefined while it is not on it yet.
    let current: string | undefined = path;
    if (commits[0].parents[0] !== start) {
      // `from` is not on this line: its own line parted from this one
      // earlier and comes in through a merge further on. Start with the
      // page as it was where they parted, if it was there then.
      const parted = commits[0].parents[0];
      current = parted
        ? await this.back(space, path, start, parted, throughTrash)
        : undefined;
    }
    for (const { hash, ours, parents, fields } of commits) {
      // A merge's net diff hides what it brought in: a page renamed away
      // and back looks untouched, one deleted beside an identical new file
      // looks renamed. Each merged line is followed on its own instead,
      // and the merge commit's own tree then says where the page is.
      if (parents.length > 1) {
        let holder = 0;
        let held = current;
        if (held === undefined) {
          // The page comes in with the parent that has `from` behind it.
          for (const [index, parent] of parents.entries()) {
            if (!(await this.reaches(space, start, parent))) continue;
            const there = await this.follow(
              space,
              path,
              start,
              parent,
              throughTrash,
            );
            if (there === null) return null;
            holder = index;
            held = there;
            break;
          }
          if (held === undefined) continue;
        }
        const merged = await this.followMerge(
          space,
          hash,
          parents,
          holder,
          held,
          throughTrash,
        );
        if (merged === null) return null;
        current = merged;
        continue;
      }
      if (current === undefined) continue;
      let renamed: string | null = null;
      let deleted = false;
      let changed = false;
      let copied = false;
      const added: string[] = [];
      for (let i = 0; i < fields.length;) {
        const status = fields[i++].trim();
        if (status.startsWith("R") || status.startsWith("C")) {
          const source = fields[i++];
          const target = fields[i++];
          if (source !== current) continue;
          if (status.startsWith("R")) renamed = target;
          else copied = true;
        } else {
          const file = fields[i++];
          if (status === "A" && isPagePath(file)) added.push(file);
          if (file !== current) continue;
          // A type change (the file became a link, or a link became a
          // file) ends the page as a deletion does: what is there after
          // it is something else, even with the same text.
          if (status === "D" || status === "T") deleted = true;
          else changed = true;
        }
      }
      // Renamed to something that is not a page Docs edits (Plan.md to
      // Plan.txt, or into .trash or another hidden folder): the page
      // ended there, as if deleted.
      if (renamed && !this.followedTo(renamed, throughTrash)) return null;
      if (renamed) current = renamed;
      else if (deleted) return null;
      // The page's path changed while another page appeared beside it.
      // A move with a new page put at the old path looks just like this
      // to git when the page is small or was rewritten, and no text check
      // tells the two apart. Docs itself makes a move a commit of its own,
      // so in its own commits this is an edit beside a new page; from
      // outside, either file may be the page, and it is neither.
      else if (changed && copied) return null;
      else if (changed && added.length && !ours) return null;
    }
    return current ?? null;
  }

  /** Whether a page renamed to `path` is still followed there: a page Docs
   *  edits, or with `throughTrash` one in the trash. */
  private followedTo(path: string, throughTrash: boolean): boolean {
    return (
      isEditablePagePath(path) ||
      (throughTrash && isPagePath(path) && path.startsWith(`${TRASH_DIR}/`))
    );
  }

  /** The commits from `from` to `to` on `to`'s own line (its first-parent
   *  chain), oldest first, each with what it changed against that line. */
  private async line(
    space: string,
    from: string,
    to: string,
  ): Promise<
    { hash: string; ours: boolean; parents: string[]; fields: string[] }[]
  > {
    // A merge shows as its diff against the line. Each commit starts with
    // a \x01 field with its parents, note and hash; its changes follow as
    // NUL-separated status and paths.
    const { stdout } = await git(
      [
        "log",
        "--reverse",
        "--first-parent",
        "-m",
        "-M",
        "-C",
        "--name-status",
        "-z",
        `--notes=${OURS_NOTES}`,
        "--format=%x01%P%x02%N%x02%H",
        `${from}..${to}`,
      ],
      { cwd: this.workDir(space) },
    );
    const commits: {
      hash: string;
      ours: boolean;
      parents: string[];
      fields: string[];
    }[] = [];
    for (const field of stdout.split("\0")) {
      if (field.startsWith("\x01")) {
        const [parents = "", note = "", hash = ""] = field
          .slice(1)
          .split("\x02");
        const list = parents.trim().split(" ").filter(Boolean);
        // Only a commit Docs noted as its own counts as one; a merge
        // brings in what others pushed.
        const ours = note.trim() === OURS_NOTES && list.length === 1;
        commits.push({ hash: hash.trim(), ours, parents: list, fields: [] });
      } else if (field) commits.at(-1)?.fields.push(field);
    }
    return commits;
  }

  /**
   * The path, in its ancestor `base`, of the page that `commit` holds at
   * `path`: undefined when the page was made after `base`, or is not one
   * that `base` can be seen to have.
   */
  private async back(
    space: string,
    path: string,
    commit: string,
    base: string,
    /** As for `follow`. */
    throughTrash = false,
  ): Promise<string | undefined> {
    const commits = await this.line(space, base, commit);
    if (!commits.length) return path;
    // Every name the page had on the line, newest first.
    const names = [path];
    let current = path;
    let touched = false;
    let made = false;
    for (const { hash, parents, fields } of commits.toReversed()) {
      let source: string | null = null;
      let here = false;
      let hit = false;
      // The other pages the line had before this commit that it changed.
      const changed = new Set<string>();
      for (let i = 0; i < fields.length;) {
        const status = fields[i++].trim().charAt(0);
        if (status === "R" || status === "C") {
          const before = fields[i++];
          if (fields[i++] !== current) {
            if (isPagePath(before)) changed.add(before);
            continue;
          }
          hit = true;
          if (status === "R") source = before;
          else here = true;
          continue;
        }
        const file = fields[i++];
        if (file !== current) {
          // Whatever the change: gone, edited, or become a link. Only a
          // path that was not there before is left out.
          if (status !== "A" && isPagePath(file)) changed.add(file);
          continue;
        }
        hit = true;
        if (status === "A" || status === "T") here = true;
      }
      if (!hit) continue;
      touched = true;
      if (parents.length > 1) {
        // A merge's diff against its line is the net of all it brought
        // in, and says little of which page became which: a page a merged
        // line renamed and rewrote shows as one gone and another made;
        // with a new page put at its old path, as that path changed; and
        // moved to where the line had another page, as both changed. So
        // the diff only names who to ask. The page came from the one page
        // of the line, at its own path or one the merge changed, that
        // followed through the merge is this one.
        const asked = new Set([current, ...changed]);
        if (source !== null) asked.add(source);
        const from: string[] = [];
        for (const file of asked) {
          if (!(await this.fileAt(space, parents[0], file))) continue;
          const now = await this.followMerge(
            space,
            hash,
            parents,
            0,
            file,
            throughTrash,
          );
          if (now === current) from.push(file);
        }
        here = from.length !== 1;
        source = here || from[0] === current ? null : from[0];
      }
      // New to this line here. From a merge it came in with another
      // line, and was not on this one before.
      if (here) {
        made = true;
        break;
      }
      if (source === null) continue;
      current = source;
      names.push(source);
    }
    const parted = commits[0].parents.at(0);
    if (parted !== base)
      return this.backAcross(
        space,
        path,
        commit,
        base,
        names,
        made || !parted ? undefined : { commit: parted, path: current },
        throughTrash,
      );
    if (made) return undefined;
    if (!touched) return current;
    // Read forward again, by the same rules as any page: one they end on
    // the way is not the page that is at `path` now. A rename a merge
    // carried is only git's guess from its net diff; the merged line is
    // followed commit by commit here.
    return (await this.follow(space, current, base, commit, throughTrash)) ===
      path
      ? current
      : undefined;
  }

  /**
   * `back` for a `base` that is not on `commit`'s own line: it came in
   * with a merge on the way, as when a line that was merged before goes
   * on and is merged again, and the two then part at that line's earlier
   * tip. Reading back along `commit`'s line passes that merge by, so the
   * page is looked for from `base` instead: its path there is the one
   * that, followed forward through the merge, is the page at `path`.
   *
   * That is tried for each name the page had on `commit`'s line since
   * (`names`: it may have been renamed and rewritten, which no diff of
   * the two ends shows), for where the page went on `base`'s side from
   * where that line began (`before`), and for whatever git's diff of the
   * two says became it.
   */
  private async backAcross(
    space: string,
    path: string,
    commit: string,
    base: string,
    names: readonly string[],
    before: { commit: string; path: string } | undefined,
    throughTrash: boolean,
  ): Promise<string | undefined> {
    const candidates = new Set(names);
    if (before) {
      const there = await this.follow(
        space,
        before.path,
        before.commit,
        base,
        throughTrash,
      );
      if (there !== null) candidates.add(there);
    }
    const { stdout } = await git(
      ["diff", "--name-status", "-M", "-C", "-z", base, commit],
      { cwd: this.workDir(space) },
    );
    const fields = stdout.split("\0").filter(Boolean);
    for (let i = 0; i < fields.length;) {
      const status = fields[i++].trim().charAt(0);
      if (status !== "R" && status !== "C") {
        i++;
        continue;
      }
      const source = fields[i++];
      if (fields[i++] === path) candidates.add(source);
    }
    for (const candidate of candidates) {
      const now = await this.follow(
        space,
        candidate,
        base,
        commit,
        throughTrash,
      );
      if (now === path) return candidate;
    }
    return undefined;
  }

  /** Whether `commit` is `ancestor` or comes after it. */
  private async reaches(
    space: string,
    ancestor: string,
    commit: string,
  ): Promise<boolean> {
    const is = await git(["merge-base", "--is-ancestor", ancestor, commit], {
      cwd: this.workDir(space),
      check: false,
    });
    return is.code === 0;
  }

  /** What `commit` holds at `path`: its content's id, and whether it is a
   *  regular file (not a link or a folder). Null when nothing is there. */
  private async entryAt(
    space: string,
    commit: string,
    path: string,
  ): Promise<{ id: string; regular: boolean } | null> {
    const held = await git(["ls-tree", "-z", commit, "--", path], {
      cwd: this.workDir(space),
    });
    const found = /^(\d+) (\w+) ([0-9a-f]+)\t/.exec(held.stdout);
    if (!found) return null;
    return {
      id: found[3],
      regular: found[1].startsWith("100") && found[2] === "blob",
    };
  }

  /** The content id of the regular file `commit` holds at `path`, if any. */
  private async fileAt(
    space: string,
    commit: string,
    path: string,
  ): Promise<string | null> {
    const entry = await this.entryAt(space, commit, path);
    return entry?.regular ? entry.id : null;
  }

  /**
   * Where the page is in the merge commit `merge`, given that its parent
   * number `from` holds it at `path`; null when the merge ended it or
   * left it unclear.
   *
   * Every other parent's line is followed on its own, from where it and
   * the first one parted: it may have renamed the page, ended it, or put
   * another page at one of its names. The merge commit can then differ
   * from what its lines add up to, so its own tree decides. The page is
   * the one file left under its names that is not another page; failing
   * that, a file the merge itself renamed it to.
   */
  private async followMerge(
    space: string,
    merge: string,
    parents: readonly string[],
    from: number,
    path: string,
    /** As for `follow`: the lines merged are followed the same way. */
    throughTrash = false,
  ): Promise<string | null> {
    const cwd = this.workDir(space);
    const anchor = parents[from];
    // Each parent that has the page, with the page's path there.
    const held: [commit: string, path: string][] = [[anchor, path]];
    for (const [index, parent] of parents.entries()) {
      if (index === from) continue;
      const met = await git(["merge-base", "--all", anchor, parent], {
        cwd,
        check: false,
      });
      // Lines that crossed before have several such points: the page
      // must be at the same place from each.
      let there: string | undefined;
      for (const [nth, base] of met.stdout.trim().split("\n").entries()) {
        if (!base) continue;
        const origin = await this.back(space, path, anchor, base, throughTrash);
        const across =
          origin === undefined
            ? undefined
            : await this.follow(space, origin, base, parent, throughTrash);
        if (across === null) return null;
        if (nth > 0 && across !== there) return null;
        there = across;
      }
      if (there !== undefined) held.push([parent, there]);
    }
    const names = [...new Set(held.map(([, at]) => at))];
    // What the page's file is in each parent, and what any other page is
    // that a parent has at one of the page's names.
    const own = new Set<string>();
    const others = new Set<string>();
    const shared = new Set<string>();
    for (const [commit, at] of held) {
      const file = await this.fileAt(space, commit, at);
      if (file) own.add(file);
    }
    for (const name of names) {
      for (const parent of parents) {
        if (held.some(([commit, at]) => commit === parent && at === name))
          continue;
        const other = await this.entryAt(space, parent, name);
        if (!other) continue;
        others.add(other.id);
        shared.add(name);
      }
    }
    let found: string | null = null;
    let same = false;
    for (const name of names) {
      const file = await this.fileAt(space, merge, name);
      if (!file) continue;
      const isOwn = own.has(file);
      const isOther = others.has(file);
      // Another page, as a parent had it.
      if (isOther && !isOwn) continue;
      // The text of both, or of neither at a name two pages had.
      if (isOther || (!isOwn && shared.has(name))) return null;
      // Two files that may each be the page.
      if (found !== null) return null;
      found = name;
      same = isOwn;
    }
    // None of its names is left for it: the merge renamed it, or ended it.
    if (found === null)
      return this.renamedByMerge(space, merge, parents, held, throughTrash);
    // As for an ordinary commit: a page whose text changed while the same
    // commit made a new page may have moved there, with another put at
    // its path. Only pages the merge itself made count; the others came
    // in with a line and were followed there.
    if (same) return found;
    return (await this.madeByMerge(space, merge, parents)).some(isPagePath)
      ? null
      : found;
  }

  /** The paths in the merge commit `merge` that none of its parents has. */
  private async madeByMerge(
    space: string,
    merge: string,
    parents: readonly string[],
  ): Promise<string[]> {
    const cwd = this.workDir(space);
    let made: Set<string> | null = null;
    for (const parent of parents) {
      const { stdout } = await git(
        [
          "diff",
          "--no-renames",
          "--diff-filter=A",
          "--name-only",
          "-z",
          parent,
          merge,
        ],
        { cwd },
      );
      const added = new Set(stdout.split("\0").filter(Boolean));
      made = made === null ? added : made.intersection(added);
    }
    return [...(made ?? [])];
  }

  /**
   * Where the merge commit `merge` itself moved a page, given each parent
   * that has it and its path there (`held`): the one page new in the
   * merge that every such parent's file became. Null when they disagree,
   * or no such page is there: a file a parent already had came in with a
   * merged line, and is another page.
   */
  private async renamedByMerge(
    space: string,
    merge: string,
    parents: readonly string[],
    held: readonly (readonly [commit: string, path: string])[],
    /** As for `follow`: the merge may have moved it to the trash. */
    throughTrash = false,
  ): Promise<string | null> {
    const cwd = this.workDir(space);
    const made = new Set(await this.madeByMerge(space, merge, parents));
    let found: string | null = null;
    for (const [parent, path] of held) {
      const { stdout } = await git(
        ["diff", "--name-status", "-M", "-C", "-z", parent, merge],
        { cwd },
      );
      const fields = stdout.split("\0").filter(Boolean);
      const targets: string[] = [];
      for (let i = 0; i < fields.length;) {
        const status = fields[i++].trim().charAt(0);
        if (status !== "R" && status !== "C") {
          i++;
          continue;
        }
        const source = fields[i++];
        const target = fields[i++];
        if (source === path && made.has(target)) targets.push(target);
      }
      if (targets.length !== 1) return null;
      if (found !== null && found !== targets[0]) return null;
      found = targets[0];
    }
    if (found === null || !this.followedTo(found, throughTrash)) return null;
    return (await this.fileAt(space, merge, found)) ? found : null;
  }

  async createPage(
    space: string,
    input: {
      parent?: string | null;
      folder?: string | null;
      title?: string;
      markdown?: string;
    },
    author?: DocsAuthor,
  ): Promise<DocsPage> {
    await this.flushCommits(space);
    await this.ensureSpace(space);
    const title = safeFileName(input.title || "Untitled");
    let dir = "";
    const parent = input.parent ? normalizeDocPath(input.parent) : null;
    if (parent) {
      if (!isPagePath(parent)) throw new DocsError("Parent is not a page.");
      dir = pageFolder(parent);
    } else if (input.folder) dir = normalizeDocPath(input.folder);
    return this.mutate(space, async () => {
      // The parent may have moved or gone while this waited for the lock.
      if (parent && !(await this.exists(space, parent)))
        throw new DocsError("Parent page not found.", 404);
      const unique = await this.uniquePath(
        space,
        joinPath(dir, `${title}.md`),
        "page",
      );
      await this.writeAtomic(this.abs(space, unique), input.markdown ?? "");
      await this.reindex(space, unique);
      await this.commitNow(space, `Create ${pageTitle(unique)}`, author);
      // The text and the commit that holds it, taken together: read after
      // the lock, the text could be a later one than the commit's.
      return this.pageAt(space, unique);
    });
  }

  async createFolder(
    space: string,
    folder: string,
    author?: DocsAuthor,
  ): Promise<string> {
    await this.flushCommits(space);
    await this.ensureSpace(space);
    const clean = normalizeDocPath(folder);
    return this.mutate(space, async () => {
      const unique = await this.uniquePath(space, clean, "folder");
      await mkdir(this.abs(space, unique), { recursive: true });
      // Git does not keep empty folders.
      await writeFile(this.abs(space, joinPath(unique, ".keep")), "");
      await this.commitNow(space, `Create folder ${basename(unique)}`, author);
      return unique;
    });
  }

  /**
   * Move or rename a page (with its folder) or a folder, and rewrite every
   * link in the space that pointed into it.
   */
  async move(
    space: string,
    from: string,
    to: string,
    author?: DocsAuthor,
  ): Promise<string> {
    await this.flushCommits(space);
    const source = normalizeDocPath(from);
    let target = normalizeDocPath(to);
    if (source === target) return source;
    if (isPagePath(source) !== isPagePath(target))
      throw new DocsError("A page moves to a page path.");
    if (target.startsWith(`${pageFolder(source)}/`))
      throw new DocsError("A page cannot move inside itself.");
    const index = await this.index(space);
    const done = await this.fenced(
      space,
      () => this.subtreePages(space, source),
      ({ reserve, confirm }) =>
        this.mutate(space, async () => {
          if (!(await this.exists(space, source)))
            throw new DocsError("Page not found.", 404);
          const moved = await confirm();
          target = await this.uniquePath(
            space,
            target,
            isPagePath(source) ? "page" : "folder",
          );
          const renames = new Map<string, string>();
          const sourceFolder = pageFolder(source);
          const targetFolder = pageFolder(target);
          for (const p of moved)
            renames.set(
              p,
              p === source
                ? target
                : targetFolder + p.slice(sourceFolder.length),
            );
          reserve(space, [...renames.values()]);
          await this.renamePage(space, source, target);
          const titleChanged = pageTitle(source) !== pageTitle(target);
          await this.commitMove(
            space,
            titleChanged && dirname(source) === dirname(target)
              ? `Rename ${pageTitle(source)} to ${pageTitle(target)}`
              : `Move ${pageTitle(source)}`,
            author,
            () => this.renamePage(space, target, source),
          );
          // Rewrite links everywhere (and the moved pages' own relative links).
          const rewritten = await this.rewriteAll(
            space,
            [...index.keys()],
            renames,
            (text, oldPath, newPath) =>
              rewriteLinks(
                text,
                oldPath,
                newPath,
                renames,
                this.wikiResolution(index, renames, index.keys()),
              ),
          );
          const state = this.state(space);
          state.index = null;
          await this.commitSettled(
            space,
            `Update links to ${pageTitle(target)}`,
            author,
            renames,
          );
          return { renames, rewritten };
        }),
      (result) => this.hooks.onMove?.(space, result.renames),
    );
    for (const { path, edit } of done.rewritten)
      this.hooks.onLinkRewrite?.(space, path, edit);
    return target;
  }

  async moveFolder(
    space: string,
    from: string,
    to: string,
    author?: DocsAuthor,
  ): Promise<string> {
    await this.flushCommits(space);
    const source = normalizeDocPath(from);
    const target = normalizeDocPath(to);
    if (isPagePath(source)) return this.move(space, source, target, author);
    // A plain folder moves like a page whose folder it is.
    const index = await this.index(space);
    const done = await this.fenced(
      space,
      () => this.subtreePages(space, source),
      ({ reserve, confirm }) =>
        this.mutate(space, async () => {
          if (!(await this.exists(space, source)))
            throw new DocsError("Folder not found.", 404);
          const pages = await confirm();
          const unique = await this.uniquePath(space, target, "folder");
          const renames = new Map<string, string>();
          for (const p of pages)
            renames.set(p, unique + p.slice(source.length));
          reserve(space, [...renames.values()]);
          await mkdir(dirname(this.abs(space, unique)) || "/", {
            recursive: true,
          });
          await rename(this.abs(space, source), this.abs(space, unique));
          await this.commitMove(
            space,
            `Move folder ${basename(source)}`,
            author,
            () => rename(this.abs(space, unique), this.abs(space, source)),
          );
          const rewritten = await this.rewriteAll(
            space,
            [...index.keys()],
            renames,
            (text, oldPath, newPath) =>
              rewriteLinks(
                text,
                oldPath,
                newPath,
                renames,
                this.wikiResolution(index, renames, index.keys()),
              ),
          );
          this.state(space).index = null;
          await this.commitSettled(
            space,
            `Update links to ${basename(unique)}`,
            author,
            renames,
          );
          return { unique, renames, rewritten };
        }),
      (result) => this.hooks.onMove?.(space, result.renames),
    );
    for (const { path, edit } of done.rewritten)
      this.hooks.onLinkRewrite?.(space, path, edit);
    return done.unique;
  }

  /**
   * Build a commit for `space` outside its checkout. Files go under
   * `abs(path)`, `commit` records the given paths on top of the
   * checkout's HEAD (or the last staged commit) through a private index,
   * and `push` offers it to the shared repository. The checkout, which
   * teammates read and a restart commits from, changes only at `install`,
   * once the shared repository has the commit.
   */
  private async openStage(space: string) {
    const root = join(this.opts.base, "staging", space, randomUUID());
    const files = join(root, "files");
    await mkdir(files, { recursive: true });
    const gitDir = join(this.workDir(space), ".git");
    const repo = ["--git-dir", gitDir, "--work-tree", files];
    let tip = (
      await git(["rev-parse", "HEAD"], { cwd: this.workDir(space) })
    ).stdout.trim();
    let shared: string | null = null;
    const abs = (path: string) => join(files, ...path.split("/"));
    return {
      abs,
      /** Commit `paths` as they are now; false when nothing changed. */
      commit: async (paths: string[], message: string, author?: DocsAuthor) => {
        const env = {
          ...authorEnv(author),
          GIT_INDEX_FILE: join(root, "index"),
        };
        const opts = { cwd: files, env };
        await git([...repo, "read-tree", tip], opts);
        for (const path of paths) {
          if (!(await stat(abs(path)).catch(() => null))) continue;
          await git([...repo, "add", "-A", "--", path], opts);
        }
        const tree = (await git([...repo, "write-tree"], opts)).stdout.trim();
        const before = (
          await git([...repo, "rev-parse", `${tip}^{tree}`], opts)
        ).stdout.trim();
        if (tree === before) return false;
        tip = (
          await git(
            [...repo, "commit-tree", tree, "-p", tip, "-m", message],
            opts,
          )
        ).stdout.trim();
        return true;
      },
      push: async () => {
        await git(["push", "-q", "origin", `${tip}:refs/heads/main`], {
          cwd: this.workDir(space),
        });
        shared = tip;
        // Published, whatever happens next: until the checkout has it,
        // nothing else may change the checkout (`catchUp`).
        this.state(space).owed = true;
      },
      /** True once the shared repository has a staged commit. */
      shared: () => shared !== null,
      /** The last commit staged. */
      tip: () => tip,
      /** Bring the checkout up to the last commit the shared repository
       *  took; one it never took stays out, like the copy it carries. */
      install: async () => {
        if (!shared) return;
        await git(["merge", "-q", "--ff-only", shared], {
          cwd: this.workDir(space),
        });
        const state = this.state(space);
        state.index = null;
        state.owed = false;
      },
      close: () => rm(root, { recursive: true, force: true }),
    };
  }

  /**
   * Rewrite links in every page after a move, on disk, and return every
   * page with the edit, for an open page to apply to its live state
   * instead of taking the disk copy, which may lag its edits (or lack a
   * link someone just typed, so it goes to every page, changed or not).
   */
  private async rewriteAll(
    space: string,
    pages: string[],
    renames: Map<string, string>,
    rewrite: (text: string, oldPath: string, newPath: string) => string | null,
  ) {
    const rewritten: Array<{
      path: string;
      edit: (markdown: string) => string | null;
    }> = [];
    for (const oldPath of pages) {
      const newPath = renames.get(oldPath) ?? oldPath;
      const text = await readFile(this.abs(space, newPath), "utf8").catch(
        () => null,
      );
      const next = text === null ? null : rewrite(text, oldPath, newPath);
      if (next !== null && next !== text)
        await this.writeAtomic(this.abs(space, newPath), next);
      rewritten.push({
        path: newPath,
        edit: (markdown) => rewrite(markdown, oldPath, newPath),
      });
    }
    return rewritten;
  }

  /**
   * Move a page with its subpages and files to another space (Private to
   * Team). Links from the old space to it stop resolving, like moving a
   * note to another vault.
   */
  async moveToSpace(
    space: string,
    path: string,
    toSpace: string,
    toFolder: string | null,
    author?: DocsAuthor,
  ): Promise<string> {
    await this.flushCommits(space);
    const clean = normalizeDocPath(path);
    if (!isPagePath(clean))
      throw new DocsError("Only pages move between spaces.");
    if (toSpace === space) throw new DocsError("The page is in that space.");
    await this.ensureSpace(toSpace);
    const index = await this.index(space);
    const destIndex = await this.index(toSpace);
    let moved: string[] = [];
    // The moved pages' links into their own subtree, rebased on the paths
    // they get in the other space; held edits get the same rewrite.
    const renames = new Map<string, string>();
    const rebase = (text: string, oldPath: string) =>
      rewriteLinks(
        text,
        oldPath,
        renames.get(oldPath) ?? oldPath,
        renames,
        this.wikiResolution(index, renames, moved, destIndex.keys()),
      );
    const done = await this.fenced(
      space,
      () => this.subtreePages(space, clean),
      async ({ reserve, confirm }) => {
        // Both spaces stay locked from the copy to the source's removal
        // (in a fixed order, so two opposite moves cannot deadlock): an
        // upload or save to the source in between would be deleted with it
        // without reaching the destination.
        const [first, second] = [space, toSpace].sort();
        return this.mutate(first, () =>
          this.mutate(second, async () => {
            if (!(await this.exists(space, clean)))
              throw new DocsError("Page not found.", 404);
            moved = await confirm();
            renames.clear();
            const wanted = joinPath(
              toFolder ? normalizeDocPath(toFolder) : "",
              basename(clean),
            );
            const unique = await this.uniquePath(toSpace, wanted, "page");
            const from = pageFolder(clean);
            const to = pageFolder(unique);
            for (const p of moved)
              renames.set(p, p === clean ? unique : to + p.slice(from.length));
            // Nobody opens the copy until the hand-off has put the moved
            // edits in it (or the move is undone).
            reserve(toSpace, [...renames.values()]);
            // The copy is built and committed beside the space's checkout,
            // not in it: until the shared repository has it, nobody reads it
            // and no restart commits it. Edits the open pages hold go into
            // it first, under both locks, and their rooms close only once a
            // pass after the commit finds nothing new. If the copy never
            // reaches the shared repository the move has not happened, and
            // the source and its rooms stay as they were; once it has, the
            // source stays on a later failure too, so nothing typed is lost.
            const stage = await this.openStage(toSpace);
            const copied = [unique, to];
            try {
              await mkdir(dirname(stage.abs(unique)), { recursive: true });
              await cp(this.abs(space, clean), stage.abs(unique));
              if (await this.exists(space, from))
                await cp(this.abs(space, from), stage.abs(to), {
                  recursive: true,
                });
              for (const [oldPath, newPath] of renames) {
                const text = await readFile(stage.abs(newPath), "utf8").catch(
                  () => null,
                );
                const next = text === null ? null : rebase(text, oldPath);
                if (next !== null && next !== text)
                  await this.writeAtomic(stage.abs(newPath), next);
              }
              const commit = async () => {
                const made = await stage.commit(
                  copied,
                  stage.shared()
                    ? `Edit ${pageTitle(unique)}`
                    : `Move ${pageTitle(unique)} here`,
                  author,
                );
                if (!made) return;
                // Every push must land, the edits typed during the first
                // one too: a failure fails the move, the hand-off keeps the
                // rooms and their edits, and the source stays.
                await stage.push();
              };
              const write = async (p: string, markdown: string) => {
                const dest = renames.get(p);
                if (!dest) return;
                await this.writeAtomic(
                  stage.abs(dest),
                  rebase(markdown, p) ?? markdown,
                );
              };
              try {
                if (this.hooks.handOff)
                  await this.hooks.handOff(space, moved, write, commit);
                else await commit();
              } finally {
                // A checkout that cannot take it yet owes the shared
                // repository a catch-up, and takes it before anything
                // else changes it (`catchUp`).
                if (stage.shared())
                  await stage
                    .install()
                    .catch((error) =>
                      console.warn(
                        `[docs] install failed for ${toSpace}:`,
                        error,
                      ),
                    );
              }
            } finally {
              await stage.close();
            }
            await rm(this.abs(space, clean), { force: true });
            await rm(this.abs(space, pageFolder(clean)), {
              recursive: true,
              force: true,
            });
            this.state(space).index = null;
            await this.commitSettled(
              space,
              `Move ${pageTitle(clean)} to another space`,
              author,
            );
            return { unique, moved };
          }),
        );
      },
      (result) => {
        // With a hand-off the rooms already closed under the locks.
        if (!this.hooks.handOff)
          for (const p of result.moved) this.hooks.onRemove?.(space, p);
      },
    );
    return done.unique;
  }

  /** Move a page (and its subpages) or a folder to the trash. */
  async remove(
    space: string,
    path: string,
    author?: DocsAuthor,
  ): Promise<void> {
    await this.flushCommits(space);
    const clean = normalizeDocPath(path);
    await this.fenced(
      space,
      () => this.subtreePages(space, clean),
      ({ confirm }) =>
        this.mutate(space, async () => {
          if (!(await this.exists(space, clean)))
            throw new DocsError("Not found.", 404);
          const removed = await confirm();
          const trashTarget = await this.uniquePath(
            space,
            joinPath(TRASH_DIR, clean),
            isPagePath(clean) ? "page" : "folder",
          );
          await this.renamePage(space, clean, trashTarget);
          this.state(space).index = null;
          await this.commitSettled(
            space,
            `Delete ${basename(clean).replace(/\.md$/i, "")}`,
            author,
          );
          return removed;
        }),
      (removed) => {
        for (const p of removed) this.hooks.onRemove?.(space, p);
      },
    );
  }

  async restoreFromTrash(
    space: string,
    trashPath: string,
    author?: DocsAuthor,
  ): Promise<string> {
    await this.flushCommits(space);
    const clean = normalizeDocPath(trashPath);
    return this.mutate(space, async () => {
      const from = joinPath(TRASH_DIR, clean);
      if (!(await this.exists(space, from)))
        throw new DocsError("Not in trash.", 404);
      const target = await this.uniquePath(
        space,
        clean,
        isPagePath(clean) ? "page" : "folder",
      );
      await this.renamePage(space, from, target);
      this.state(space).index = null;
      await this.commitNow(space, `Restore ${pageTitle(target)}`, author);
      return target;
    });
  }

  async deleteForever(space: string, trashPath: string, author?: DocsAuthor) {
    await this.flushCommits(space);
    const clean = normalizeDocPath(trashPath);
    if (!isPagePath(clean)) throw new DocsError("Only pages are in trash.");
    await this.mutate(space, async () => {
      const from = joinPath(TRASH_DIR, clean);
      // The folder goes only with its page, so a name that never was in
      // the trash removes nothing.
      if (!(await this.exists(space, from)))
        throw new DocsError("Not in trash.", 404);
      await rm(this.abs(space, from), { force: true });
      await rm(this.abs(space, pageFolder(from)), {
        recursive: true,
        force: true,
      });
      await this.commitNow(space, `Delete ${pageTitle(clean)} forever`, author);
    });
  }

  /** Save an uploaded file in the page's folder; returns its link. */
  async saveAttachment(
    space: string,
    pagePath: string,
    name: string,
    bytes: Uint8Array,
    author?: DocsAuthor,
  ): Promise<{ path: string; link: string }> {
    const page = normalizeDocPath(pagePath);
    await this.ensureSpace(space);
    const ext = (/\.[a-z0-9]{1,8}$/i.exec(name)?.[0] ?? "").toLowerCase();
    const stem =
      safeFileName(name.slice(0, name.length - ext.length))
        .toLowerCase()
        .replace(/\s+/g, "-")
        .replace(/[^a-z0-9._-]/g, "")
        // What was dropped may have left a dot in front (`東京.v2`), and a
        // name that starts with one is hidden: no link would reach it.
        .replace(/^\.+/, "")
        .slice(0, 60) || "file";
    const path = await this.exclusive(space, async () => {
      // The page may have moved or gone while this waited for the lock.
      if (!(await this.exists(space, page)))
        throw new DocsError("Page moved or deleted.", 404);
      const unique = await this.uniquePath(
        space,
        joinPath(pageFolder(page), `${stem}${ext}`),
        isPagePath(ext) ? "page" : "file",
      );
      await this.writeAtomic(this.abs(space, unique), bytes);
      this.scheduleCommit(space, author ? [author] : []);
      return unique;
    });
    return { path, link: relativeLink(page, path) };
  }

  // -------------------------------------------------------------------------
  // Git

  private scheduleCommit(space: string, authors: DocsAuthor[]) {
    const state = this.state(space);
    for (const author of authors)
      state.pendingAuthors.set(author.email || author.name, author);
    if (!state.firstPendingAt) state.firstPendingAt = Date.now();
    if (state.commitTimer) clearTimeout(state.commitTimer);
    const wait = Math.max(
      0,
      Math.min(
        COMMIT_IDLE_MS,
        state.firstPendingAt + COMMIT_MAX_MS - Date.now(),
      ),
    );
    state.commitTimer = setTimeout(() => {
      state.commitTimer = null;
      void this.flushCommits(space).catch((error) =>
        console.warn(`[docs] commit failed for ${space}:`, error),
      );
    }, wait);
  }

  /**
   * Try a failed commit again after a backoff, with its authors, and keep
   * trying: the change is already on disk and acknowledged, so it must
   * reach history and the shared repository without another edit.
   */
  private retryCommit(space: string, authors: DocsAuthor[]) {
    const state = this.state(space);
    for (const author of authors)
      state.pendingAuthors.set(author.email || author.name, author);
    if (!state.firstPendingAt) state.firstPendingAt = Date.now();
    if (state.commitTimer) clearTimeout(state.commitTimer);
    const wait = Math.min(
      COMMIT_MAX_MS,
      COMMIT_RETRY_MS * 2 ** Math.min(state.commitFailures, 16),
    );
    state.commitFailures++;
    state.commitTimer = setTimeout(() => {
      state.commitTimer = null;
      void this.flushCommits(space).catch((error) =>
        console.warn(`[docs] commit failed for ${space}:`, error),
      );
    }, wait);
  }

  /** Commit everything written but not committed yet, and push any
   *  commit the shared repository lacks. A failure is tried again. */
  async flushCommits(space: string): Promise<void> {
    const state = this.state(space);
    if (state.commitTimer) {
      clearTimeout(state.commitTimer);
      state.commitTimer = null;
    }
    if (!state.firstPendingAt) {
      // Another caller may have taken the pending saves and still be
      // committing them: they are in history only once it is done.
      await state.flushing;
      return;
    }
    try {
      await this.exclusive(space, () => this.commitWaiting(space));
    } catch (error) {
      // The commit never started (the checkout could not catch up): the
      // saves and their authors are still waiting, with nothing set to
      // try again.
      if (state.firstPendingAt && !state.commitTimer)
        this.retryCommit(space, []);
      throw error;
    }
  }

  /**
   * Commit the saves waiting for their commit, in their authors' names,
   * and try again later when that fails (inside `exclusive`). The authors
   * are taken here, under the lock, with the changes they made: whoever
   * commits the changes has their names, and a caller still queued for
   * the lock has taken neither.
   */
  private async commitWaiting(space: string): Promise<void> {
    const state = this.state(space);
    if (state.commitTimer) {
      clearTimeout(state.commitTimer);
      state.commitTimer = null;
    }
    const authors = [...state.pendingAuthors.values()];
    state.pendingAuthors.clear();
    state.firstPendingAt = 0;
    const commit = this.commitChanges(space, authors);
    const settled = commit.then(
      () => {},
      () => {},
    );
    state.flushing = settled;
    void settled.then(() => {
      if (state.flushing === settled) state.flushing = null;
    });
    try {
      await commit;
    } catch (error) {
      await this.retryFailed(space, authors);
      throw error;
    }
    state.commitFailures = 0;
  }

  /**
   * Try a failed commit again later (inside `exclusive`). Its authors go
   * back to waiting only while their changes still need a commit: when
   * the commit was made and only its push failed, they are in history
   * already, and would otherwise be named for the next person's save.
   */
  private async retryFailed(space: string, authors: DocsAuthor[]) {
    const uncommitted = await this.changedFiles(space).then(
      (files) => files.length > 0,
      () => true,
    );
    this.retryCommit(space, uncommitted ? authors : []);
  }

  /** Commit and push whatever the checkout holds that is not committed
   *  yet: saves waiting for their commit (inside `exclusive`). */
  private async commitChanges(space: string, authors: DocsAuthor[]) {
    const files = await this.changedFiles(space);
    if (!files.length) {
      // An earlier commit whose push failed.
      if (await this.aheadOfBare(space)) await this.pushOrMerge(space);
      return;
    }
    const titles = [...new Set(files.filter(isPagePath).map(pageTitle))];
    const message = titles.length
      ? `Edit ${titles.slice(0, 3).join(", ")}${titles.length > 3 ? ` and ${titles.length - 3} more` : ""}`
      : "Add files";
    const coAuthors = authors
      .slice(1)
      .map(
        (a) =>
          `Co-authored-by: ${a.name} <${a.email || "docs@opensession.local"}>`,
      );
    await this.commitNow(
      space,
      coAuthors.length ? `${message}\n\n${coAuthors.join("\n")}` : message,
      authors[0],
    );
  }

  /** True when the checkout has commits the shared repository lacks. */
  private async aheadOfBare(space: string): Promise<boolean> {
    const ahead = await git(["rev-list", "--count", "origin/main..HEAD"], {
      cwd: this.workDir(space),
      check: false,
    });
    return Number(ahead.stdout.trim()) > 0;
  }

  private async changedFiles(space: string): Promise<string[]> {
    const { stdout } = await git(["status", "--porcelain", "-z"], {
      cwd: this.workDir(space),
    });
    return stdout
      .split("\0")
      .filter(Boolean)
      .map((line) => line.slice(3));
  }

  /** Commit and push all changes in the checkout (inside `exclusive`). */
  private async commitNow(space: string, message: string, author?: DocsAuthor) {
    // A commit made just before and not offered yet (`commitMove`) goes
    // with this one, or alone when this one has nothing to add.
    if (
      (await this.commitLocal(space, message, author)) ||
      (await this.aheadOfBare(space))
    )
      await this.pushOrMerge(space);
  }

  /** Commit what the checkout holds without offering it to the shared
   *  repository yet; false when nothing changed. */
  private async commitLocal(
    space: string,
    message: string,
    author?: DocsAuthor,
  ): Promise<boolean> {
    const cwd = this.workDir(space);
    // Never finish a merge by committing what it left behind.
    await this.abortMerge(space);
    await git(["add", "-A"], { cwd });
    const staged = await git(["diff", "--cached", "--quiet"], {
      cwd,
      check: false,
    });
    if (staged.code === 0) return false;
    await git(["commit", "-q", "-m", message], { cwd, env: authorEnv(author) });
    await markOurs(cwd);
    return true;
  }

  /**
   * Commit a move that was just made on disk, before any link to the
   * moved pages is rewritten: every file goes to its new path exactly as
   * it was. A page is followed through history by what each commit did
   * to it, and a page whose text the same commit changed (its own links,
   * which may be all there is to it) would look deleted, and another
   * made. The link rewrites follow in a commit of their own, and both
   * are offered together (`commitSettled`).
   *
   * The commit cannot wait for a retry, which would find the links
   * already rewritten. When git's index is held by another process it is
   * made beside the index instead (`commitAside`); when it cannot be made
   * at all, the move is taken back (`undo`) and fails, before any link is
   * rewritten or editor told, for the mover to try again.
   */
  private async commitMove(
    space: string,
    message: string,
    author: DocsAuthor | undefined,
    undo: () => Promise<void>,
  ) {
    const cwd = this.workDir(space);
    // Put git's index back on the branch, where it can be: a try that got
    // as far as staging the move must not leave it staged once the move
    // is taken back, and a commit made beside the index leaves it behind.
    const unstage = () => git(["reset", "-q"], { cwd, check: false });
    try {
      await this.commitLocal(space, message, author);
      return;
    } catch (error) {
      console.warn(`[docs] move commit failed for ${space}:`, error);
      await unstage();
    }
    try {
      await this.commitAside(space, message, author);
      await unstage();
    } catch (error) {
      console.warn(`[docs] move not committed for ${space}:`, error);
      await undo();
      throw new DocsError(
        "The move could not be saved just now. Try again in a moment.",
        503,
      );
    }
  }

  /**
   * Commit what the checkout holds without using git's index: the tree is
   * built in an index of its own and the branch is moved to the new
   * commit. The checkout's index is left as it was, behind the branch,
   * until the next commit stages everything again.
   */
  private async commitAside(
    space: string,
    message: string,
    author?: DocsAuthor,
  ): Promise<void> {
    const cwd = this.workDir(space);
    const dir = join(this.opts.base, "staging", space);
    await mkdir(dir, { recursive: true });
    const index = join(dir, `${randomUUID()}.index`);
    const env = { ...authorEnv(author), GIT_INDEX_FILE: index };
    try {
      const head = await this.head(space);
      await git(["read-tree", head], { cwd, env });
      await git(["add", "-A"], { cwd, env });
      const tree = (await git(["write-tree"], { cwd, env })).stdout.trim();
      const before = (
        await git(["rev-parse", `${head}^{tree}`], { cwd })
      ).stdout.trim();
      if (tree === before) return;
      const commit = (
        await git(["commit-tree", tree, "-p", head, "-m", message], {
          cwd,
          env,
        })
      ).stdout.trim();
      // Only from the commit it was built on.
      await git(["update-ref", "HEAD", commit, head], { cwd });
      await markOurs(cwd, commit);
    } finally {
      await rm(index, { force: true });
    }
  }

  private async pushOrMerge(space: string) {
    const cwd = this.workDir(space);
    const push = await git(["push", "-q", "origin", "HEAD:main"], {
      cwd,
      check: false,
    });
    if (push.code === 0) return;
    // Someone (a session) pushed first: merge theirs, keeping ours where
    // both changed the same lines, then push again. Open pages take the
    // merge now; their next save would otherwise write over it.
    await this.merged(space, await this.mergeRemote(space));
    await git(["push", "-q", "origin", "HEAD:main"], { cwd });
  }

  /** Tell open pages and the index about files a merge changed. */
  private async merged(space: string, changes: MergedFile[]) {
    if (!changes.length) return;
    this.state(space).index = null;
    // Renames: open pages follow them, all at once as for a move made
    // here, so pages that traded paths each keep their own room.
    const moves = new Map<string, string>();
    for (const { path, status, from } of changes)
      if (status === "R" && from && isPagePath(from) && isPagePath(path))
        moves.set(from, path);
    if (moves.size) this.hooks.onMove?.(space, moves);
    const moving = this.state(space).moving;
    for (const { path, before, replaced } of changes) {
      if (!isPagePath(path)) continue;
      // Where the page's editors are: still at its old path when the
      // move that put it here is the commit being pushed.
      const open = moving?.get(path) ?? path;
      if (replaced) this.hooks.onUnclear?.(space, open);
      const text = await this.plain(space, path)
        .then((file) => readFile(file, "utf8"))
        .catch(() => null);
      if (text !== null)
        this.hooks.onExternalWrite?.(space, open, text, before);
      else this.hooks.onRemove?.(space, open);
    }
  }

  /** Fetch the bare repository and merge it; returns the changed files
   *  with what each held before. */
  private async mergeRemote(space: string): Promise<MergedFile[]> {
    const cwd = this.workDir(space);
    await git(["fetch", "-q", "origin", "main"], { cwd });
    const before = (await git(["rev-parse", "HEAD"], { cwd })).stdout.trim();
    const remote = (
      await git(["rev-parse", "origin/main"], { cwd })
    ).stdout.trim();
    if (before === remote) return [];
    const isAncestor = await git(
      ["merge-base", "--is-ancestor", remote, "HEAD"],
      {
        cwd,
        check: false,
      },
    );
    if (isAncestor.code === 0) return [];
    try {
      // By its id, so what is merged is what was looked at above.
      await git(
        [
          "merge",
          "-q",
          "-X",
          "ours",
          "-m",
          "Merge remote-tracking branch 'origin/main'",
          remote,
        ],
        { cwd, env: authorEnv() },
      );
    } catch (error) {
      if (!(await this.concludeMerge(space))) throw error;
    }
    await this.dropLinks(space);
    const { stdout } = await git(
      ["diff", "--name-status", "-M", "-C", "-z", before, "HEAD"],
      { cwd },
    );
    const fields = stdout.split("\0").filter(Boolean);
    const diff: { path: string; status: string; from?: string }[] = [];
    for (let i = 0; i < fields.length;) {
      const status = fields[i++].trim().charAt(0);
      if (status === "R" || status === "C") {
        const from = fields[i++];
        diff.push({ path: fields[i++], status, from });
      } else diff.push({ path: fields[i++], status });
    }
    // Every page the push may have moved, deleted or replaced: the net
    // diff, and any path one of its commits deleted, renamed away or
    // turned into a link, which a later commit may have put back.
    // A merge among the pushed commits can delete a page itself, so its
    // diff against each parent counts too (`-m`).
    const gone = await git(
      [
        "log",
        "-m",
        "--no-renames",
        "--diff-filter=DT",
        "--name-only",
        "--format=",
        "-z",
        `${before}..${remote}`,
      ],
      { cwd },
    );
    const candidates = new Set(gone.stdout.split("\0").filter(Boolean));
    for (const { path, from } of diff) {
      candidates.add(path);
      if (from) candidates.add(from);
    }
    // Each page's identity, followed commit by commit as `locate` does,
    // decides what happened to it, whatever the net diff shows. It is
    // followed into the merged result, not just along what was pushed: a
    // page this checkout renamed since the two met has both names.
    const head = (await git(["rev-parse", "HEAD"], { cwd })).stdout.trim();
    const traced = new Map<string, string | null>();
    for (const page of candidates) {
      if (!isPagePath(page)) continue;
      const had = await git(["cat-file", "-e", `${before}:${page}`], {
        cwd,
        check: false,
      });
      if (had.code !== 0) continue;
      const now = await this.follow(space, page, before, head);
      if (now !== page) traced.set(page, now);
    }
    // Moves first, keyed by where each page went, then what each page's
    // old path holds now. A path another page moved to holds that page,
    // even where its own page moved away (two pages swapping paths).
    const moves = new Map<string, string>();
    for (const [page, now] of traced)
      if (now !== null && (await this.exists(space, now))) moves.set(page, now);
    const arrived = new Set(moves.values());
    const files = new Map<string, Omit<MergedFile, "before">>();
    for (const [page, now] of moves)
      files.set(now, { path: now, status: "R", from: page });
    for (const page of traced.keys()) {
      if (arrived.has(page)) continue;
      if (await this.exists(space, page))
        files.set(page, { path: page, status: "M", replaced: true });
      else if (!moves.has(page)) files.set(page, { path: page, status: "D" });
    }
    // The rest: pages new to this checkout, edits, and other files. A
    // rename git guessed from content is a new file unless the page's own
    // history went there.
    for (const { path, status, from } of diff) {
      if (files.has(path) || moves.has(path)) continue;
      if (status === "R") {
        files.set(path, { path, status: "A" });
        if (from && !files.has(from) && !moves.has(from))
          files.set(from, { path: from, status: "D" });
      } else files.set(path, { path, status, from });
    }
    return Promise.all(
      [...files.values()].map(async (file) => {
        // A renamed page's before is the file it was renamed from.
        const was = file.status === "R" ? file.from : file.path;
        const old = await git(["show", `${before}:${was}`], {
          cwd,
          check: false,
        });
        return { ...file, before: old.code === 0 ? old.stdout : null };
      }),
    );
  }

  /**
   * Finish a merge git stopped on. `-X ours` settles lines both sides
   * changed, not a page one side deleted while the other edited it, or two
   * files at one path. A deletion wins, whoever made it: the page ended,
   * and the edits to it stay in history. Anything else keeps this
   * checkout's file. False when there was no merge to finish, or it could
   * not be finished: the checkout is then as it was before the merge,
   * never left for a later commit to complete.
   */
  private async concludeMerge(space: string): Promise<boolean> {
    const cwd = this.workDir(space);
    const merging = await git(["rev-parse", "-q", "--verify", "MERGE_HEAD"], {
      cwd,
      check: false,
    });
    if (merging.code !== 0) return false;
    try {
      const { stdout } = await git(["ls-files", "-u", "-z"], { cwd });
      // Each unmerged path lists the sides that have it: 1 the common
      // ancestor, 2 this checkout, 3 the pushed commits.
      const sides = new Map<string, Set<string>>();
      for (const entry of stdout.split("\0").filter(Boolean)) {
        const tab = entry.indexOf("\t");
        const stage = entry.slice(0, tab).split(" ").at(-1) ?? "";
        const path = entry.slice(tab + 1);
        sides.set(path, (sides.get(path) ?? new Set()).add(stage));
      }
      for (const [path, has] of sides) {
        const deleted = has.has("1") && !(has.has("2") && has.has("3"));
        if (deleted) await git(["rm", "-q", "-f", "--", path], { cwd });
        else {
          if (has.has("2"))
            await git(["checkout", "--ours", "--", path], { cwd });
          await git(["add", "--", path], { cwd });
        }
      }
      await git(["commit", "-q", "--no-edit"], { cwd, env: authorEnv() });
      return true;
    } catch (error) {
      console.warn(`[docs] could not finish a merge for ${space}:`, error);
      await git(["merge", "--abort"], { cwd, check: false });
      return false;
    }
  }

  /** Pick up commits pushed straight to the bare repository. */
  private async maybeSync(space: string): Promise<void> {
    const state = this.state(space);
    if (Date.now() - state.lastSync < SYNC_INTERVAL_MS) return;
    state.lastSync = Date.now();
    await this.syncFromBare(space);
  }

  async syncFromBare(space: string): Promise<string[]> {
    await this.ensureSpace(space);
    const bareHead = await git(
      ["--git-dir", this.bareDir(space), "rev-parse", "main"],
      {
        check: false,
      },
    );
    const workHead = await git(["rev-parse", "HEAD"], {
      cwd: this.workDir(space),
      check: false,
    });
    if (bareHead.stdout.trim() === workHead.stdout.trim()) return [];
    await this.flushCommits(space);
    const changed = await this.exclusive(space, () => this.takeRemote(space));
    return changed.flatMap((file) =>
      file.from && file.status === "R" ? [file.from, file.path] : [file.path],
    );
  }

  /** Merge in what the shared repository has, tell open pages, and push
   *  what it lacks (inside `exclusive`). */
  private async takeRemote(space: string): Promise<MergedFile[]> {
    const files = await this.mergeRemote(space);
    // Open pages follow the merge before the lock goes, as for a push
    // that merged (`pushOrMerge`): a save queued behind it then finds
    // its page where it is now, or finds it ended.
    await this.merged(space, files);
    // Push what the bare repository lacks: a merge, or a commit whose
    // push failed earlier (a briefly locked ref), which would otherwise
    // stay local until the next edit.
    if (files.length || (await this.aheadOfBare(space)))
      await git(["push", "-q", "origin", "HEAD:main"], {
        cwd: this.workDir(space),
        check: false,
      });
    return files;
  }

  async close(): Promise<void> {
    for (const [space, state] of this.spaces) {
      await this.flushCommits(space).catch(() => {});
      // A commit that still fails is committed on the next start.
      if (state.commitTimer) clearTimeout(state.commitTimer);
      state.commitTimer = null;
    }
  }
}

/**
 * Rewrite a page's links after pages moved. `oldPath` is where the page
 * was, `newPath` where it is now; `renames` maps old to new paths.
 * Returns null when nothing changed.
 */
export function rewriteLinks(
  source: string,
  oldPath: string,
  newPath: string,
  renames: Map<string, string>,
  wiki: WikiResolution,
): string | null {
  const page = loadMarkdown(source);
  let changed = false;
  const mapTarget = (resolved: string): string => {
    const direct = renames.get(resolved);
    if (direct) return direct;
    for (const [from, to] of renames) {
      const folder = pageFolder(from);
      if (resolved.startsWith(`${folder}/`))
        return pageFolder(to) + resolved.slice(folder.length);
    }
    return resolved;
  };
  const fixHref = (href: string): string => {
    const resolved = resolveLink(oldPath, href);
    if (!resolved) return href;
    const target = mapTarget(resolved);
    if (target === resolved && oldPath === newPath) return href;
    const hash = href.includes("#") ? href.slice(href.indexOf("#")) : "";
    const next = relativeLink(newPath, target) + hash;
    // Keep the link as written when it still points at the same file.
    if (resolveLink(newPath, href) === target) return href;
    return next;
  };
  const visit = (node: JSONNode) => {
    for (const mark of node.marks ?? []) {
      if (mark.type !== "link" || typeof mark.attrs?.href !== "string")
        continue;
      const next = fixHref(mark.attrs.href);
      if (next !== mark.attrs.href) {
        mark.attrs = { ...mark.attrs, href: next };
        changed = true;
      }
    }
    if (
      node.type === "image" &&
      !node.attrs?.wiki &&
      typeof node.attrs?.src === "string"
    ) {
      const next = fixHref(node.attrs.src);
      if (next !== node.attrs.src) {
        node.attrs = { ...node.attrs, src: next };
        changed = true;
      }
    }
    if (
      node.type === "image" &&
      node.attrs?.wiki &&
      typeof node.attrs?.src === "string" &&
      node.attrs.src.includes("/")
    ) {
      // `![[Plan/diagram.png]]` is a path from the space's root (a bare
      // name is looked up anywhere, so it needs nothing). Only the path
      // changes: the embed stays a wiki embed with its size.
      const src: string = node.attrs.src;
      let resolved: string | null = null;
      try {
        resolved = normalizeDocPath(src);
      } catch {}
      const moved = resolved ? mapTarget(resolved) : null;
      if (resolved && moved && moved !== resolved) {
        node.attrs = { ...node.attrs, src: moved };
        changed = true;
      }
    }
    if (node.type === "wikiLink" && typeof node.attrs?.target === "string") {
      // A target keeps pointing at the page it opened before the move.
      // If its spelling now finds another page (or none), it is written the
      // same way for the new path (a bare name stays bare, a path a path)
      // and, when that still finds another page, as the page's full path.
      const target: string = node.attrs.target;
      const hashAt = target.indexOf("#");
      const name = (hashAt === -1 ? target : target.slice(0, hashAt)).trim();
      const rest = hashAt === -1 ? "" : target.slice(hashAt);
      const resolved = wiki.before(name, oldPath);
      const expected = resolved ? mapTarget(resolved) : null;
      if (
        expected &&
        wiki.exists(expected) &&
        wiki.after(name, newPath) !== expected
      ) {
        const ext = /\.md$/i.test(name) ? ".md" : "";
        const full = expected.replace(/\.md$/i, "") + ext;
        const same = name.includes("/") ? full : pageTitle(expected) + ext;
        // The shortest spelling that finds the page: as written, then its
        // path (which a sibling folder can still shadow), then the path
        // from the space's root, which nothing shadows. A rooted target
        // ending in .md names the file exactly, so `Release.md.md` needs
        // its full filename.
        const next =
          [same, full, `/${full}`].find(
            (spelling) => wiki.after(spelling, newPath) === expected,
          ) ?? `/${expected}`;
        if (next !== name) {
          node.attrs = { ...node.attrs, target: next + rest };
          changed = true;
        }
      }
    }
    for (const child of node.content ?? []) visit(child);
  };
  visit(page.doc);
  if (!changed) return null;
  return toMarkdown(page.doc, page.frontmatter, page.preserved);
}
