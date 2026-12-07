/**
 * Live co-editing rooms, one per open page, on the docs worker.
 *
 * A room holds the page as a Yjs document and speaks the y-protocols sync
 * and awareness messages with every editor that has the page open. Edits
 * are written back to the page's Markdown file shortly after they happen
 * (and committed in batches by the service); a file changed underneath, by
 * a rename, a restore or an agent's push, is merged into the live document.
 *
 * The Yjs state of each page is kept on disk next to the index, so a room
 * reopened later keeps the same document identity and an editor that was
 * offline merges its edits instead of duplicating the page.
 */

import { createHash, randomUUID } from "node:crypto";
import { mkdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import * as decoding from "lib0/decoding";
import * as encoding from "lib0/encoding";
import * as awarenessProtocol from "y-protocols/awareness";
import * as syncProtocol from "y-protocols/sync";
import * as Y from "yjs";
import { isEditablePagePath } from "../../shared/docs/paths";
import {
  COLLAB_AWARENESS,
  COLLAB_CONTROL,
  COLLAB_SYNC,
  type CollabControl,
  type DocsAuthor,
  type DocsPagePin,
} from "../../shared/docs/types";
import {
  applyDocToYDoc,
  loadMarkdown,
  metaOf,
  seedYDoc,
  toMarkdown,
  yDocFrontmatter,
  yDocJSON,
  type PreservedBlocks,
} from "./model";
import { merge3 } from "./merge";
import { DocsError, type DocsService } from "./service";

const SAVE_DEBOUNCE_MS = 700;
/** What a pinned editor hears when its page cannot be found. */
const PAGE_GONE =
  "This page was deleted, moved out of this space, or replaced.";
/** A pinned page's lookup raced a move: look again. */
const RETRY = Symbol("docs-pin-retry");
const SAVE_MAX_MS = 4_000;
const ROOM_GRACE_MS = 30_000;
/** A save that failed is tried again after this long, doubling up to
 *  `SAVE_RETRY_MAX_MS` while it keeps failing. */
const SAVE_RETRY_MS = 500;
const SAVE_RETRY_MAX_MS = 30_000;
/** Closes a connection the client should open again (its page was
 *  replaced): only 4404 and 4410 make the client stay closed. */
const COLLAB_REOPEN = 4409;
/** Marks a transaction that came from the file, not from an editor. */
const FROM_FILE = Symbol("docs-file");
/** Marks a link rewrite after a move: an edit, saved like one. */
const LINK_REWRITE = Symbol("docs-link-rewrite");
/** Marks a file change merged with unsaved edits: saved like an edit. */
const MERGED_FILE = Symbol("docs-merged-file");

export interface CollabTransport {
  send(connId: string, data: Uint8Array): void;
  close(connId: string, code: number, reason: string): void;
}

interface Conn {
  id: string;
  user: DocsAuthor;
  room: Room;
  /** Awareness client ids this connection controls. */
  clients: Set<number>;
  queue: Uint8Array[] | null;
  /** Opened as the page was written (a card): it leaves when a push makes
   *  it unclear which file that page became. */
  pin?: DocsPagePin;
}

/** A frame held while its page moved, with who sent it: it outlives the
 *  socket, so an editor who closes the tab mid-move keeps the edit. */
interface Held {
  connId: string;
  user: DocsAuthor;
  data: Uint8Array;
}

interface Room {
  key: string;
  space: string;
  path: string;
  doc: Y.Doc;
  awareness: awarenessProtocol.Awareness;
  conns: Map<string, Conn>;
  preserved: PreservedBlocks | undefined;
  lastWritten: string | null;
  authors: Map<string, DocsAuthor>;
  saveTimer: ReturnType<typeof setTimeout> | null;
  firstDirtyAt: number;
  /** Saves that failed in a row, for a reason another try may get past
   *  (the checkout could not be written just then). While this is not 0
   *  the room has edits that are nowhere else: it is saved again with a
   *  growing wait, and stays open until that works or its page ends. */
  failedSaves: number;
  /** The last save could not write the Markdown: the file lacks edits
   *  this room has (`flush` with `strict`). A failure to store the Yjs
   *  state alone does not count; the file is whole then. */
  unwritten: boolean;
  closeTimer: ReturnType<typeof setTimeout> | null;
  ready: Promise<void>;
  saving: Promise<void>;
  closed: boolean;
  /** The page this room edited is gone (deleted, or replaced by a push):
   *  a save still waiting for the space's lock writes nothing. */
  gone: boolean;
  /** Moves and deletes under way on this page (`fence`). */
  fences: number;
  /** Frames that arrived while fenced, applied on release. */
  held: Held[];
}

function roomKey(space: string, path: string): string {
  return `${space}\u0000${path}`;
}

function control(message: CollabControl): Uint8Array {
  const encoder = encoding.createEncoder();
  encoding.writeVarUint(encoder, COLLAB_CONTROL);
  encoding.writeVarString(encoder, JSON.stringify(message));
  return encoding.toUint8Array(encoder);
}

export class DocsCollab {
  private readonly rooms = new Map<string, Room>();
  /** The last read, write, move or delete of each saved Yjs state file:
   *  the next waits for it (`onStateFiles`). */
  private readonly stateQueue = new Map<string, Promise<void>>();
  private readonly conns = new Map<string, Conn>();
  /** Pages under a move or delete (`fence`), by room key, whether or not
   *  a room is open: new editors wait until it finishes. */
  private readonly pathFences = new Map<
    string,
    { count: number; done: Promise<void>; release: () => void }
  >();
  /** Moves and deletes begun, so a pinned open can tell whether one ran
   *  while it looked its page up. */
  private fenceCount = 0;
  /** Frames from editors waiting on a fenced page, by connection. */
  private readonly waiting = new Map<string, Uint8Array[]>();

  constructor(
    private readonly service: DocsService,
    private readonly transport: CollabTransport,
    private readonly stateDir: string,
  ) {
    service.hooks = {
      onExternalWrite: (space, path, markdown, before) =>
        this.applyExternal(space, path, markdown, before),
      flushOpen: (space, path, strict) => this.flush(space, [path], strict),
      onLinkRewrite: (space, path, edit) => this.rewrite(space, path, edit),
      onMove: (space, moves) => this.move(space, moves),
      handOff: (space, paths, write, commit) =>
        this.handOff(space, paths, write, commit),
      onRemove: (space, path) => this.remove(space, path),
      onUnclear: (space, path) => this.retire(space, path),
      fence: (space, paths) => this.fence(space, paths),
      reserve: (space, paths) => this.reserve(space, paths),
    };
  }

  /**
   * Where a pinned page is now, or null once it is gone. RETRY when a move
   * or delete began during the lookup, whose answer may then be stale. A
   * clean answer is only acted on in the tick it arrives, before any move
   * can begin, so the room it opens is the pinned page: a later move fences
   * that room and its editors follow.
   */
  private async pinned(
    space: string,
    pin: DocsPagePin,
  ): Promise<string | null | typeof RETRY> {
    // A move half done reads as neither place: wait until none runs.
    for (let gates = this.spaceFences(space); gates.length;) {
      await Promise.all(gates);
      gates = this.spaceFences(space);
    }
    const began = this.fenceCount;
    let located: string | null;
    try {
      located = await this.service.locate(space, pin.path, pin.version);
    } catch {
      located = null;
    }
    return began === this.fenceCount && !this.spaceFences(space).length
      ? located
      : RETRY;
  }

  /** The moves and deletes running in a space, as promises of their end. */
  private spaceFences(space: string): Promise<void>[] {
    const prefix = roomKey(space, "");
    return [...this.pathFences]
      .filter(([key]) => key.startsWith(prefix))
      .map(([, gate]) => gate.done);
  }

  // -------------------------------------------------------------------------
  // Persistence of the Yjs state

  private statePath(space: string, path: string): string {
    const hash = createHash("sha1").update(path).digest("hex");
    return join(this.stateDir, space, `${hash}.ystate`);
  }

  /**
   * Run `op` on these state files once every earlier operation on any of
   * them is done, one at a time per file. Loads, saves, moves and deletes
   * all go through here, so a delete is never undone by a write that
   * started before it, and a load never sees a state that is going.
   */
  private onStateFiles<T>(files: string[], op: () => Promise<T>): Promise<T> {
    const run = Promise.all(
      files.map((file) => this.stateQueue.get(file)),
    ).then(op);
    const settled = run.then(
      () => {},
      () => {},
    );
    for (const file of files) this.stateQueue.set(file, settled);
    void settled.then(() => {
      for (const file of files)
        if (this.stateQueue.get(file) === settled) this.stateQueue.delete(file);
    });
    return run;
  }

  private loadState(space: string, path: string): Promise<Uint8Array | null> {
    const file = this.statePath(space, path);
    return this.onStateFiles([file], async () => {
      const bytes = await readFile(file).catch(() => null);
      return bytes ? new Uint8Array(bytes) : null;
    });
  }

  /** Delete a page's saved Yjs state, after any write already queued. */
  private dropState(space: string, path: string) {
    const file = this.statePath(space, path);
    void this.onStateFiles([file], () => rm(file, { force: true })).catch(
      () => {},
    );
  }

  private saveState(room: Room): Promise<void> {
    const file = this.statePath(room.space, room.path);
    return this.onStateFiles([file], async () => {
      // The page ended while this waited: its state would bring back an
      // identity that is gone. A move queued after this write waits for
      // it, so a page that moved since still writes here and the move
      // carries the state, latest edits included.
      if (room.gone) return;
      await mkdir(join(this.stateDir, room.space), { recursive: true });
      const tmp = `${file}.${randomUUID()}.tmp`;
      await writeFile(tmp, Y.encodeStateAsUpdate(room.doc));
      await rename(tmp, file).catch(async (error: unknown) => {
        await rm(tmp, { force: true });
        throw error;
      });
    });
  }

  // -------------------------------------------------------------------------
  // Rooms

  private openRoom(space: string, path: string): Room {
    const key = roomKey(space, path);
    const existing = this.rooms.get(key);
    if (existing) {
      if (existing.closeTimer) clearTimeout(existing.closeTimer);
      existing.closeTimer = null;
      return existing;
    }
    const doc = new Y.Doc({ gc: true });
    const awareness = new awarenessProtocol.Awareness(doc);
    awareness.setLocalState(null);
    const room: Room = {
      key,
      space,
      path,
      doc,
      awareness,
      conns: new Map(),
      preserved: undefined,
      lastWritten: null,
      authors: new Map(),
      saveTimer: null,
      firstDirtyAt: 0,
      failedSaves: 0,
      unwritten: false,
      closeTimer: null,
      ready: Promise.resolve(),
      saving: Promise.resolve(),
      closed: false,
      gone: false,
      fences: 0,
      held: [],
    };
    room.ready = this.load(room);
    this.rooms.set(key, room);

    doc.on("update", (update: Uint8Array, origin: unknown) => {
      const encoder = encoding.createEncoder();
      encoding.writeVarUint(encoder, COLLAB_SYNC);
      syncProtocol.writeUpdate(encoder, update);
      const message = encoding.toUint8Array(encoder);
      for (const conn of room.conns.values()) this.sendTo(conn, message);
      if (origin === FROM_FILE) return;
      const conn =
        origin && typeof origin === "object" && "id" in origin
          ? (origin as Conn)
          : null;
      if (conn) room.authors.set(conn.user.email || conn.user.name, conn.user);
      this.scheduleSave(room);
    });

    awareness.on(
      "update",
      (
        {
          added,
          updated,
          removed,
        }: { added: number[]; updated: number[]; removed: number[] },
        origin: unknown,
      ) => {
        const changed = [...added, ...updated, ...removed];
        const conn =
          origin && typeof origin === "object" && "clients" in origin
            ? (origin as Conn)
            : null;
        if (conn) {
          for (const id of added) conn.clients.add(id);
          for (const id of removed) conn.clients.delete(id);
        }
        const encoder = encoding.createEncoder();
        encoding.writeVarUint(encoder, COLLAB_AWARENESS);
        encoding.writeVarUint8Array(
          encoder,
          awarenessProtocol.encodeAwarenessUpdate(awareness, changed),
        );
        const message = encoding.toUint8Array(encoder);
        for (const other of room.conns.values()) this.sendTo(other, message);
      },
    );
    return room;
  }

  private async load(room: Room) {
    const [source, state] = await Promise.all([
      this.service.readSource(room.space, room.path),
      this.loadState(room.space, room.path),
    ]);
    if (source === null) throw new Error("Page not found.");
    const page = loadMarkdown(source);
    room.preserved = page.preserved;
    room.lastWritten = source;
    if (state) {
      try {
        Y.applyUpdate(room.doc, state, FROM_FILE);
      } catch {
        // A damaged state file: start a new document from the file.
      }
    }
    if (metaOf(room.doc).get("epoch") === undefined) {
      // No saved state (or it was unreadable): a new document identity.
      const fresh = new Y.Doc({ gc: true });
      seedYDoc(fresh, page);
      metaOf(fresh).set("epoch", randomUUID());
      Y.applyUpdate(room.doc, Y.encodeStateAsUpdate(fresh), FROM_FILE);
      fresh.destroy();
    } else {
      // The saved document may be behind the file (edited while closed).
      const current = toMarkdown(
        yDocJSON(room.doc),
        yDocFrontmatter(room.doc),
        page.preserved,
      );
      if (current !== source) applyDocToYDoc(room.doc, page, FROM_FILE);
    }
    await this.saveState(room).catch(() => {});
  }

  private sendTo(conn: Conn, message: Uint8Array) {
    if (conn.queue) conn.queue.push(message);
    else this.transport.send(conn.id, message);
  }

  async open(
    connId: string,
    space: string,
    requested: string,
    user: DocsAuthor,
    pin?: DocsPagePin,
  ) {
    // A page being moved or deleted opens once that finishes: at its old
    // path if the move failed, or not at all if it went. A pinned page is
    // found again after every wait (see `pinned`).
    // Only a page Docs lists is opened: nothing hidden, or in a hidden
    // folder, whatever is on disk there.
    if (!isEditablePagePath(requested)) {
      this.transport.send(connId, control({ t: "error", message: PAGE_GONE }));
      this.transport.close(connId, 4404, "not found");
      return;
    }
    let path = requested;
    const early: Uint8Array[] = [];
    this.waiting.set(connId, early);
    for (;;) {
      if (pin) {
        const located = await this.pinned(space, pin);
        if (this.waiting.get(connId) !== early) return; // Left while waiting.
        if (located === RETRY) continue;
        if (located === null) {
          this.waiting.delete(connId);
          this.transport.send(
            connId,
            control({
              t: "error",
              message: PAGE_GONE,
            }),
          );
          this.transport.close(connId, 4404, "not found");
          return;
        }
        path = located;
      }
      const gate = this.pathFences.get(roomKey(space, path));
      if (!gate) break;
      await gate.done;
      if (this.waiting.get(connId) !== early) return; // Left while waiting.
    }
    this.waiting.delete(connId);
    const room = this.openRoom(space, path);
    const conn: Conn = {
      id: connId,
      user,
      room,
      clients: new Set(),
      queue: early,
      pin,
    };
    this.conns.set(connId, conn);
    room.conns.set(connId, conn);
    try {
      await room.ready;
    } catch (error) {
      this.transport.send(
        connId,
        control({
          t: "error",
          message:
            error instanceof Error ? error.message : "Could not open page.",
        }),
      );
      this.transport.close(connId, 4404, "not found");
      this.close(connId);
      this.rooms.delete(room.key);
      room.doc.destroy();
      return;
    }
    if (!this.conns.has(connId)) return;
    const pending = conn.queue ?? [];
    conn.queue = null;
    // Identity first, so a client holding another incarnation resets
    // before merging anything.
    this.transport.send(
      connId,
      control({ t: "hello", epoch: String(metaOf(room.doc).get("epoch")) }),
    );
    // A pinned page that moved since the client last saw it: it follows.
    if (room.path !== requested)
      this.transport.send(connId, control({ t: "moved", path: room.path }));
    const encoder = encoding.createEncoder();
    encoding.writeVarUint(encoder, COLLAB_SYNC);
    syncProtocol.writeSyncStep1(encoder, room.doc);
    this.transport.send(connId, encoding.toUint8Array(encoder));
    const states = [...room.awareness.getStates().keys()];
    if (states.length) {
      const aw = encoding.createEncoder();
      encoding.writeVarUint(aw, COLLAB_AWARENESS);
      encoding.writeVarUint8Array(
        aw,
        awarenessProtocol.encodeAwarenessUpdate(room.awareness, states),
      );
      this.transport.send(connId, encoding.toUint8Array(aw));
    }
    // What it sent while loading is taken as if it arrived now: held, if
    // the page is fenced by then.
    for (const message of pending) this.accept(conn, message);
  }

  message(connId: string, data: Uint8Array) {
    const early = this.waiting.get(connId);
    if (early) {
      early.push(new Uint8Array(data));
      return;
    }
    const conn = this.conns.get(connId);
    if (!conn) return;
    if (conn.queue) {
      // Still loading: hold incoming frames until the room is ready.
      conn.queue.push(new Uint8Array(data));
      return;
    }
    this.accept(conn, data);
  }

  /** Take a frame from an editor: into the room, or held while the page
   *  is fenced. */
  private accept(conn: Conn, data: Uint8Array) {
    if (conn.room.fences) {
      // The page is moving, being deleted or being written by an agent:
      // apply after, where the page is then.
      conn.room.held.push({
        connId: conn.id,
        user: conn.user,
        data: new Uint8Array(data),
      });
      return;
    }
    this.handle(conn, data);
  }

  private handle(conn: Conn, data: Uint8Array) {
    // Frames queued while loading are the client's; outgoing frames for it
    // were sent directly, so everything in the queue is incoming.
    try {
      const decoder = decoding.createDecoder(data);
      const type = decoding.readVarUint(decoder);
      if (type === COLLAB_SYNC) {
        const encoder = encoding.createEncoder();
        encoding.writeVarUint(encoder, COLLAB_SYNC);
        syncProtocol.readSyncMessage(decoder, encoder, conn.room.doc, conn);
        if (encoding.length(encoder) > 1)
          this.transport.send(conn.id, encoding.toUint8Array(encoder));
      } else if (type === COLLAB_AWARENESS) {
        awarenessProtocol.applyAwarenessUpdate(
          conn.room.awareness,
          decoding.readVarUint8Array(decoder),
          conn,
        );
      }
    } catch (error) {
      console.warn("[docs] bad collab frame:", error);
    }
  }

  close(connId: string) {
    if (this.waiting.delete(connId)) return;
    const conn = this.conns.get(connId);
    if (!conn) return;
    this.conns.delete(connId);
    const room = conn.room;
    room.conns.delete(connId);
    if (conn.clients.size)
      awarenessProtocol.removeAwarenessStates(
        room.awareness,
        [...conn.clients],
        null,
      );
    if (room.conns.size === 0 && !room.closed) {
      void this.save(room)
        .then(() => this.service.flushCommits(room.space))
        .catch(() => {});
      room.closeTimer = setTimeout(() => {
        room.closeTimer = null;
        this.dispose(room);
      }, ROOM_GRACE_MS);
    }
  }

  private dispose(room: Room) {
    // A fenced room winds down after its move (the fence's release).
    if (room.conns.size || room.fences) return;
    // Its last save may still wait for the space's lock behind a merge
    // that ends the page: the room stays where that merge can find it
    // until the save is done.
    // Someone may come back meanwhile, and leave again with a save of
    // their own: the room winds down after the latest one, or on its own
    // grace timer if one runs again.
    const saving = room.saving;
    void saving.finally(() => {
      if (room.closed || room.conns.size || room.fences || room.closeTimer)
        return;
      if (room.saving !== saving) {
        this.dispose(room);
        return;
      }
      // Its edits are not saved yet: the room is all there is of them.
      // The save that gets them written winds it down (`save`).
      if (room.failedSaves) return;
      if (this.rooms.get(room.key) === room) this.rooms.delete(room.key);
      room.closed = true;
      if (room.saveTimer) clearTimeout(room.saveTimer);
      room.doc.destroy();
    });
  }

  // -------------------------------------------------------------------------
  // Saving

  private scheduleSave(room: Room) {
    if (!room.firstDirtyAt) room.firstDirtyAt = Date.now();
    if (room.saveTimer) clearTimeout(room.saveTimer);
    const wait = Math.max(
      0,
      Math.min(SAVE_DEBOUNCE_MS, room.firstDirtyAt + SAVE_MAX_MS - Date.now()),
    );
    room.saveTimer = setTimeout(() => {
      room.saveTimer = null;
      void this.save(room);
    }, wait);
  }

  private save(room: Room): Promise<void> {
    if (room.saveTimer) {
      clearTimeout(room.saveTimer);
      room.saveTimer = null;
    }
    room.saving = room.saving.then(async () => {
      if (!room.firstDirtyAt || room.closed) return;
      room.firstDirtyAt = 0;
      const markdown = toMarkdown(
        yDocJSON(room.doc),
        yDocFrontmatter(room.doc),
        room.preserved,
      );
      const authors = [...room.authors.values()];
      room.authors.clear();
      // Whether the checkout took the Markdown (the authors with it).
      let handed = markdown === room.lastWritten;
      if (handed) room.unwritten = false;
      try {
        if (!handed) {
          const written = await this.service.savePage(
            room.space,
            () => (room.gone ? null : room.path),
            markdown,
            authors,
            room.lastWritten,
          );
          handed = true;
          room.unwritten = false;
          // The page ended while this save waited: its edits go with it.
          if (written === null) return;
          room.lastWritten = markdown;
          // The file had changes this room had not seen: they were merged
          // into it, and come back to everyone here the same way.
          if (written !== markdown && !room.closed)
            this.mergeFile(room, written, markdown);
          const saved = control({ t: "saved", at: Date.now() });
          for (const conn of room.conns.values()) this.sendTo(conn, saved);
        }
        await this.saveState(room);
        this.saved(room);
      } catch (error) {
        console.warn(
          `[docs] save failed for ${room.space}/${room.path}:`,
          error,
        );
        room.firstDirtyAt = room.firstDirtyAt || Date.now();
        // The edits are still theirs when they are saved after all: the
        // authors go back, ahead of anyone who typed meanwhile.
        if (!handed) {
          // Not when Docs refused: the page is not there to be written.
          room.unwritten = !(error instanceof DocsError);
          const later = [...room.authors.values()];
          room.authors.clear();
          for (const author of [...authors, ...later])
            room.authors.set(author.email || author.name, author);
        }
        // Docs said no (the page is not there to write): asking again
        // gets the same answer. Anything else may pass, so try again.
        if (error instanceof DocsError) this.saved(room);
        else this.retrySave(room);
      }
    });
    return room.saving;
  }

  /** A save went through, or will not: a room kept open only for it
   *  winds down. */
  private saved(room: Room) {
    if (!room.failedSaves) return;
    room.failedSaves = 0;
    if (!room.conns.size && !room.closeTimer) this.dispose(room);
  }

  /** Save again after a wait that grows with each failure in a row. */
  private retrySave(room: Room) {
    const wait = Math.min(
      SAVE_RETRY_MS * 2 ** room.failedSaves,
      SAVE_RETRY_MAX_MS,
    );
    room.failedSaves++;
    if (room.saveTimer) clearTimeout(room.saveTimer);
    room.saveTimer = setTimeout(() => {
      room.saveTimer = null;
      void this.save(room);
    }, wait);
  }

  /**
   * Save these pages' rooms now (all of the space's with no paths). A
   * save that fails is tried again later either way; with `strict` the
   * call fails too, for a caller that goes on to read or write the file
   * and must not do so while a room holds edits the file lacks.
   */
  async flush(space: string, paths: string[], strict = false) {
    const wanted = new Set(paths);
    const rooms = [...this.rooms.values()].filter(
      (room) =>
        room.space === space && (!paths.length || wanted.has(room.path)),
    );
    await Promise.all(rooms.map((room) => this.save(room)));
    if (strict && rooms.some((room) => room.unwritten && !room.closed))
      throw new DocsError(
        "The page has edits that could not be saved just now. Try again in a moment.",
        503,
      );
  }

  /**
   * Hold new editors of these paths until the returned release, whether or
   * not the pages exist yet: a move reserves the paths it is about to
   * create, so nobody opens a copy that is not final (a room started from
   * it would later save its stale snapshot over the moved edits).
   */
  reserve(space: string, paths: string[]): () => void {
    this.fenceCount++;
    const keys = paths.map((path) => roomKey(space, path));
    for (const key of keys) {
      const gate = this.pathFences.get(key);
      if (gate) {
        gate.count++;
        continue;
      }
      const { promise, resolve } = Promise.withResolvers<void>();
      this.pathFences.set(key, { count: 1, done: promise, release: resolve });
    }
    let released = false;
    return () => {
      if (released) return;
      released = true;
      for (const key of keys) {
        const gate = this.pathFences.get(key);
        if (!gate || --gate.count) continue;
        this.pathFences.delete(key);
        gate.release();
      }
    };
  }

  /**
   * Save these pages' rooms and hold every frame that arrives until the
   * returned release, so a move or delete works on a final state and no
   * save of the old path lands while it runs. The caller re-keys or
   * closes the rooms before releasing: held edits then apply at the new
   * path, or go with the deleted page.
   */
  async fence(space: string, paths: string[]): Promise<() => void> {
    const wanted = new Set(paths);
    const rooms = [...this.rooms.values()].filter(
      (room) => room.space === space && wanted.has(room.path),
    );
    for (const room of rooms) room.fences++;
    const unreserve = this.reserve(space, paths);
    await Promise.all(rooms.map((room) => this.save(room)));
    return () => {
      unreserve();
      for (const room of rooms) {
        room.fences--;
        if (room.fences) continue;
        if (room.closed) {
          room.held = [];
          continue;
        }
        this.applyHeld(room);
        // Everyone left during the move: save and wind down as on close.
        if (!room.conns.size) {
          void this.save(room)
            .then(() => this.service.flushCommits(room.space))
            .catch(() => {});
          if (room.closeTimer) clearTimeout(room.closeTimer);
          room.closeTimer = setTimeout(() => {
            room.closeTimer = null;
            this.dispose(room);
          }, ROOM_GRACE_MS);
        }
      }
    };
  }

  /**
   * Apply the frames held during a move. An editor still here gets the
   * usual replies; one who left has their edits applied in their name
   * (sync replies have nobody to go to).
   */
  private applyHeld(room: Room) {
    for (const { connId, user, data } of room.held.splice(0)) {
      const conn = this.conns.get(connId);
      if (conn?.room === room) {
        this.handle(conn, data);
        continue;
      }
      try {
        const decoder = decoding.createDecoder(data);
        if (decoding.readVarUint(decoder) !== COLLAB_SYNC) continue;
        syncProtocol.readSyncMessage(
          decoder,
          encoding.createEncoder(),
          room.doc,
          { id: connId, user },
        );
      } catch (error) {
        console.warn("[docs] bad held frame:", error);
      }
    }
  }

  async flushAll() {
    await Promise.all([...this.rooms.values()].map((room) => this.save(room)));
  }

  /** Save every room and drop them all, for shutdown. */
  async shutdown() {
    await this.flushAll();
    for (const room of [...this.rooms.values()]) {
      if (room.closeTimer) clearTimeout(room.closeTimer);
      room.conns.clear();
      this.dispose(room);
      await room.saving;
    }
  }

  // -------------------------------------------------------------------------
  // Changes from outside the room

  applyExternal(
    space: string,
    path: string,
    markdown: string,
    before?: string | null,
  ) {
    const room = this.rooms.get(roomKey(space, path));
    if (!room || room.closed) return;
    void room.ready.then(() => {
      if (room.closed) return;
      this.mergeFile(
        room,
        markdown,
        before === undefined ? room.lastWritten : before,
      );
    });
  }

  /**
   * Take a file's new content into a room. `base` is the file the change
   * was made to: edits the room made since then are merged with it, not
   * replaced. Runs in one tick, so no edit lands between reading the
   * state and applying it.
   */
  private mergeFile(room: Room, markdown: string, base: string | null) {
    const current = toMarkdown(
      yDocJSON(room.doc),
      yDocFrontmatter(room.doc),
      room.preserved,
    );
    const merged =
      base === null || current === base
        ? markdown
        : merge3(base, current, markdown).text;
    room.lastWritten = markdown;
    if (merged === current) return;
    const page = loadMarkdown(merged);
    room.preserved = page.preserved;
    applyDocToYDoc(
      room.doc,
      page,
      merged === markdown ? FROM_FILE : MERGED_FILE,
    );
    void this.saveState(room).catch(() => {});
  }

  /**
   * Apply a move's link rewrite to a page's live state, not its file: the
   * file may not have the latest edits yet, and replacing the document
   * with it would delete them for everyone. Runs in one tick, so no edit
   * lands between reading the state and applying the rewrite.
   */
  rewrite(
    space: string,
    path: string,
    edit: (markdown: string) => string | null,
  ) {
    const room = this.rooms.get(roomKey(space, path));
    if (!room || room.closed) return;
    void room.ready.then(() => {
      if (room.closed) return;
      // The move rewrote the file the same way, so the room's copy of the
      // file follows; a save then merges against the rewritten file.
      if (room.lastWritten !== null)
        room.lastWritten = edit(room.lastWritten) ?? room.lastWritten;
      const current = toMarkdown(
        yDocJSON(room.doc),
        yDocFrontmatter(room.doc),
        room.preserved,
      );
      const next = edit(current);
      if (next === null || next === current) return;
      const page = loadMarkdown(next);
      room.preserved = page.preserved;
      applyDocToYDoc(room.doc, page, LINK_REWRITE);
      void this.save(room);
    });
  }

  /**
   * Re-key the rooms of moved pages, from each key to its value. Every
   * source is detached before any destination is taken, so pages that
   * swap paths, or move along a chain, each keep their own room. A room
   * still at a destination after that belongs to a page that is gone (it
   * was deleted before another page took its path): it closes, and its
   * saved state goes, before the moved page arrives.
   */
  move(space: string, moves: ReadonlyMap<string, string>) {
    const states = [...moves].map(([from, to], i) => ({
      from: this.statePath(space, from),
      parked: `${this.statePath(space, from)}.moving-${i}`,
      to: this.statePath(space, to),
    }));
    const files = states.flatMap(({ from, to }) => [from, to]);
    void this.onStateFiles(files, async () => {
      await mkdir(join(this.stateDir, space), { recursive: true });
      await Promise.all(
        states.map(({ from, parked }) => rename(from, parked).catch(() => {})),
      );
      await Promise.all(
        states.map(({ to }) => rm(to, { force: true }).catch(() => {})),
      );
      await Promise.all(
        states.map(({ parked, to }) => rename(parked, to).catch(() => {})),
      );
    }).catch(() => {});
    const detached: Array<{ room: Room; to: string }> = [];
    for (const [from, to] of moves) {
      const room = this.rooms.get(roomKey(space, from));
      if (!room) continue;
      this.rooms.delete(room.key);
      detached.push({ room, to });
    }
    for (const to of moves.values()) {
      const stale = this.rooms.get(roomKey(space, to));
      if (stale) this.closeRoom(stale);
    }
    for (const { room, to } of detached) {
      room.path = to;
      room.key = roomKey(space, to);
      this.rooms.set(room.key, room);
      const message = control({ t: "moved", path: to });
      for (const conn of room.conns.values()) this.sendTo(conn, message);
    }
  }

  /**
   * The pages moved to another space: write the edits their rooms hold to
   * the new copies with `write` and `commit` them, repeating while edits
   * arrive during a commit, and close the rooms in the same tick as the
   * pass that finds nothing new, so no frame lands in between. People in
   * them are not carried over, since they may not reach the other space.
   * A failed write or commit marks every drained room dirty again and
   * rethrows, so the edits stay and save to the page where it still is.
   */
  async handOff(
    space: string,
    paths: string[],
    write: (path: string, markdown: string) => Promise<void>,
    commit: () => Promise<void>,
  ) {
    const rooms: Room[] = [];
    for (const path of paths) {
      const room = this.rooms.get(roomKey(space, path));
      if (room && !room.closed) rooms.push(room);
    }
    await Promise.all(rooms.map((room) => room.ready));
    const drained: Array<{ room: Room; authors: DocsAuthor[] }> = [];
    // Write every room's edits until a pass finds none; true if any.
    const drain = async () => {
      let any = false;
      for (let wrote = true; wrote;) {
        wrote = false;
        for (const room of rooms) {
          this.applyHeld(room);
          if (room.saveTimer) clearTimeout(room.saveTimer);
          room.saveTimer = null;
          if (!room.firstDirtyAt) continue;
          room.firstDirtyAt = 0;
          const markdown = toMarkdown(
            yDocJSON(room.doc),
            yDocFrontmatter(room.doc),
            room.preserved,
          );
          const authors = [...room.authors.values()];
          room.authors.clear();
          drained.push({ room, authors });
          await write(room.path, markdown);
          wrote = any = true;
        }
      }
      return any;
    };
    try {
      for (let committed = false; ; committed = true) {
        const wrote = await drain();
        if (committed && !wrote) break;
        await commit();
      }
    } catch (error) {
      for (const { room, authors } of drained) {
        for (const author of authors)
          room.authors.set(author.email || author.name, author);
        this.scheduleSave(room);
      }
      throw error;
    }
    for (const path of paths) this.remove(space, path);
  }

  remove(space: string, path: string) {
    this.dropState(space, path);
    const room = this.rooms.get(roomKey(space, path));
    if (room) this.closeRoom(room);
  }

  /** Close a room whose page is gone: its editors leave, nothing saves. */
  private closeRoom(room: Room) {
    room.closed = true;
    room.gone = true;
    const message = control({ t: "removed" });
    for (const conn of [...room.conns.values()]) {
      this.transport.send(conn.id, message);
      this.transport.close(conn.id, 4410, "removed");
      this.conns.delete(conn.id);
    }
    room.conns.clear();
    this.rooms.delete(room.key);
    if (room.saveTimer) clearTimeout(room.saveTimer);
    room.doc.destroy();
  }

  /**
   * A push left it unclear which file this page became, or replaced it:
   * the room was the old page, so it goes, and nothing it holds (edits it
   * took, or a save still waiting for the space's lock) is written to a
   * file that may be another page. Editors who opened it as it was
   * written leave with PAGE_GONE. Those who opened the path reconnect,
   * find a new room for what is there now, and start over in it.
   */
  retire(space: string, path: string) {
    const room = this.rooms.get(roomKey(space, path));
    // With no room open, the old page's saved state still names its
    // identity: an editor reconnecting later must start over, not sync
    // edits made offline for the old page into this one.
    if (!room || room.closed) {
      this.dropState(space, path);
      return;
    }
    const gone = control({ t: "error", message: PAGE_GONE });
    for (const conn of [...room.conns.values()]) {
      if (conn.pin) {
        this.transport.send(conn.id, gone);
        this.transport.close(conn.id, 4404, "not found");
      } else this.transport.close(conn.id, COLLAB_REOPEN, "replaced");
      this.conns.delete(conn.id);
      room.conns.delete(conn.id);
      if (conn.clients.size)
        awarenessProtocol.removeAwarenessStates(
          room.awareness,
          [...conn.clients],
          null,
        );
    }
    room.closed = true;
    room.gone = true;
    this.rooms.delete(room.key);
    if (room.saveTimer) clearTimeout(room.saveTimer);
    if (room.closeTimer) clearTimeout(room.closeTimer);
    this.dropState(space, path);
    void room.saving.finally(() => room.doc.destroy());
  }

  /** Who is in each open page, for presence in lists. */
  presence(space: string): Record<string, DocsAuthor[]> {
    const out: Record<string, DocsAuthor[]> = {};
    for (const room of this.rooms.values()) {
      if (room.space !== space || !room.conns.size) continue;
      const seen = new Map<string, DocsAuthor>();
      for (const conn of room.conns.values())
        seen.set(conn.user.email || conn.user.name, conn.user);
      out[room.path] = [...seen.values()];
    }
    return out;
  }
}
