/**
 * The browser end of a Docs page's live co-editing session: a Yjs document
 * kept in sync with the page's room on the server over
 * /api/docs/collab (server: docs/collab.ts), plus awareness for the cursors
 * and faces of everyone else on the page.
 *
 * Reconnects on its own. The server sends the room's identity (`epoch`)
 * before anything else; if it differs from the one this document was synced
 * with, the room was recreated from the file, and merging would duplicate
 * the page, so the provider reports `reset` and the editor starts over with
 * a fresh document.
 *
 * It does not reconnect once the server closed it because its person may
 * no longer use it (`COLLAB_REVOKED`): they signed out, were taken off the
 * team, or sign-in was turned on or off. The server refused what was typed
 * last, but this document still holds it, and a reconnect, as whoever the
 * browser is by then, would offer it again as that person's own. So the
 * provider ends, reports `revoked`, and its document is never sent again.
 *
 * The same holds when nothing told it so. A connection that merely dropped
 * may come back after its person signed out, someone else signed in, or
 * sign-in was turned on or off, and what was typed while it was down is
 * still here. The server says what let each connection in (`admitted`)
 * before anything else; the provider sends nothing on a connection until
 * it has seen that and the room's greeting, and if a reconnect was let in
 * as anything other than the first connection was, it ends as revoked.
 */

import * as decoding from "lib0/decoding";
import * as encoding from "lib0/encoding";
import * as awarenessProtocol from "y-protocols/awareness";
import * as syncProtocol from "y-protocols/sync";
import * as Y from "yjs";
import { z } from "zod";
import {
  COLLAB_AWARENESS,
  COLLAB_CONTROL,
  COLLAB_REVOKED,
  COLLAB_SYNC,
  type CollabControl,
  type DocsPagePin,
} from "../../shared/docs/types";
import { BASE_PATH } from "./base";

export type CollabStatus = "connecting" | "synced" | "offline";

export interface CollabEvents {
  status: (status: CollabStatus) => void;
  /** The connection ended for good, and its document with it: the server
   *  closed it with COLLAB_REVOKED, or let a reconnect in as someone
   *  else. */
  revoked: () => void;
  saved: (at: number) => void;
  moved: (path: string) => void;
  removed: () => void;
  reset: () => void;
  error: (message: string) => void;
}

const MAX_BACKOFF_MS = 10_000;

// oxlint-disable-next-line typescript/no-explicit-any -- one set per event, typed at on() and emit()
type Listener = (...args: any[]) => void;

/** Who made a Yjs change: this provider (from the server), "connection",
 *  or a local transaction's own origin. */
type UpdateOrigin = Y.Transaction["origin"];

const collabControl = z.discriminatedUnion("t", [
  z.object({ t: z.literal("admitted"), as: z.string() }),
  z.object({ t: z.literal("hello"), epoch: z.string() }),
  z.object({ t: z.literal("moved"), path: z.string() }),
  z.object({ t: z.literal("removed") }),
  z.object({ t: z.literal("error"), message: z.string() }),
  z.object({ t: z.literal("saved"), at: z.number() }),
]) satisfies z.ZodType<CollabControl>;

export class DocsCollabProvider {
  readonly doc: Y.Doc;
  readonly awareness: awarenessProtocol.Awareness;
  status: CollabStatus = "connecting";
  /** Set once the first sync with the server finished. */
  synced = false;
  /** Local edits not yet acknowledged as saved by the server. */
  unsaved = false;
  private socket: WebSocket | null = null;
  /** What the server let this document's first connection in as. */
  private admittedAs: string | null = null;
  /** The connection the server said that of, and the one the room has
   *  greeted: nothing is sent on any other. */
  private admitted: WebSocket | null = null;
  private greeted: WebSocket | null = null;
  private epoch: string | null = null;
  private attempts = 0;
  private retryTimer: ReturnType<typeof setTimeout> | null = null;
  private destroyed = false;
  private listeners = new Map<keyof CollabEvents, Set<Listener>>();

  constructor(
    readonly space: string,
    public path: string,
    /** The page as it was written: every connect, reconnects included,
     *  asks the server for that page wherever it is now, never a later
     *  page at its path. */
    public pin?: DocsPagePin,
  ) {
    this.doc = new Y.Doc();
    this.awareness = new awarenessProtocol.Awareness(this.doc);
    this.doc.on("update", this.onDocUpdate);
    this.awareness.on("update", this.onAwarenessUpdate);
    window.addEventListener("online", this.onOnline);
    this.connect();
  }

  /** Whether destroy() ran: a destroyed provider never reconnects. */
  get closed(): boolean {
    return this.destroyed;
  }

  /** The page was renamed here: the room follows it on the server. */
  renamed(path: string) {
    this.path = path;
  }

  on<K extends keyof CollabEvents>(
    event: K,
    listener: CollabEvents[K],
  ): () => void {
    const set = this.listeners.get(event) ?? new Set<Listener>();
    this.listeners.set(event, set);
    set.add(listener);
    return () => set.delete(listener);
  }

  private emit<K extends keyof CollabEvents>(
    event: K,
    ...args: Parameters<CollabEvents[K]>
  ) {
    for (const listener of this.listeners.get(event) ?? []) listener(...args);
  }

  private setStatus(status: CollabStatus) {
    if (this.status === status) return;
    this.status = status;
    this.emit("status", status);
  }

  private url(): string {
    const proto = location.protocol === "https:" ? "wss:" : "ws:";
    const params = new URLSearchParams({ space: this.space, path: this.path });
    if (this.pin) {
      params.set("pinPath", this.pin.path);
      params.set("pinVersion", this.pin.version);
    }
    return `${proto}//${location.host}${BASE_PATH}/api/docs/collab?${params}`;
  }

  private connect() {
    if (this.destroyed) return;
    this.setStatus(this.synced ? "offline" : "connecting");
    const socket = new WebSocket(this.url());
    socket.binaryType = "arraybuffer";
    this.socket = socket;
    socket.onopen = () => {
      this.attempts = 0;
    };
    socket.onmessage = (event) => {
      if (this.socket !== socket || !(event.data instanceof ArrayBuffer))
        return;
      this.receive(new Uint8Array(event.data));
    };
    socket.onclose = (event) => {
      if (this.socket !== socket) return;
      this.socket = null;
      // Others no longer see us; drop their cursors until we are back.
      awarenessProtocol.removeAwarenessStates(
        this.awareness,
        [...this.awareness.getStates().keys()].filter(
          (id) => id !== this.doc.clientID,
        ),
        "connection",
      );
      if (event.code === COLLAB_REVOKED) {
        this.revoke();
        return;
      }
      if (event.code === 4410 || event.code === 4404 || this.destroyed) {
        this.setStatus("offline");
        return;
      }
      this.setStatus("offline");
      const delay = Math.min(MAX_BACKOFF_MS, 400 * 2 ** this.attempts++);
      this.retryTimer = setTimeout(() => this.connect(), delay);
    };
  }

  /** Never again with this document: see the note at the top. */
  private revoke() {
    this.setStatus("offline");
    this.destroy();
    this.emit("revoked");
  }

  private send(data: Uint8Array) {
    if (this.socket?.readyState !== WebSocket.OPEN) return;
    // Not before the server said what let this connection in and the room
    // greeted it. The sync that follows the greeting carries whatever was
    // typed in the meantime.
    if (this.greeted !== this.socket) return;
    // SAFETY: lib0 encoders allocate plain ArrayBuffers, never shared ones.
    this.socket.send(data as Uint8Array<ArrayBuffer>);
  }

  private receive(data: Uint8Array) {
    const decoder = decoding.createDecoder(data);
    const type = decoding.readVarUint(decoder);
    if (type === COLLAB_CONTROL) {
      const control = collabControl.safeParse(
        JSON.parse(decoding.readVarString(decoder)),
      );
      if (control.success) this.control(control.data);
      return;
    }
    if (type === COLLAB_SYNC) {
      const encoder = encoding.createEncoder();
      encoding.writeVarUint(encoder, COLLAB_SYNC);
      const kind = syncProtocol.readSyncMessage(
        decoder,
        encoder,
        this.doc,
        this,
      );
      if (encoding.length(encoder) > 1)
        this.send(encoding.toUint8Array(encoder));
      if (kind === syncProtocol.messageYjsSyncStep2 && !this.synced) {
        this.synced = true;
      }
      if (kind === syncProtocol.messageYjsSyncStep2) this.setStatus("synced");
      return;
    }
    if (type === COLLAB_AWARENESS) {
      awarenessProtocol.applyAwarenessUpdate(
        this.awareness,
        decoding.readVarUint8Array(decoder),
        this,
      );
    }
  }

  private control(message: CollabControl) {
    switch (message.t) {
      case "admitted": {
        if (this.admittedAs !== null && this.admittedAs !== message.as) {
          this.revoke();
          return;
        }
        this.admittedAs = message.as;
        this.admitted = this.socket;
        return;
      }
      case "hello": {
        // A room speaks only after the gateway said what let us in.
        if (this.admitted !== this.socket) return;
        if (this.epoch && this.epoch !== message.epoch) {
          // Another incarnation of the page: start over instead of merging.
          this.destroy();
          this.emit("reset");
          return;
        }
        this.epoch = message.epoch;
        this.greeted = this.socket;
        // Ask for the server's state, offer ours, and say who we are.
        const encoder = encoding.createEncoder();
        encoding.writeVarUint(encoder, COLLAB_SYNC);
        syncProtocol.writeSyncStep1(encoder, this.doc);
        this.send(encoding.toUint8Array(encoder));
        if (this.awareness.getLocalState()) {
          const aw = encoding.createEncoder();
          encoding.writeVarUint(aw, COLLAB_AWARENESS);
          encoding.writeVarUint8Array(
            aw,
            awarenessProtocol.encodeAwarenessUpdate(this.awareness, [
              this.doc.clientID,
            ]),
          );
          this.send(encoding.toUint8Array(aw));
        }
        return;
      }
      case "saved":
        this.unsaved = false;
        this.emit("saved", message.at);
        return;
      case "moved":
        this.path = message.path;
        this.emit("moved", message.path);
        return;
      case "removed":
        this.emit("removed");
        return;
      case "error":
        this.emit("error", message.message);
        return;
    }
  }

  private onDocUpdate = (update: Uint8Array, origin: UpdateOrigin) => {
    if (origin === this) return;
    this.unsaved = true;
    const encoder = encoding.createEncoder();
    encoding.writeVarUint(encoder, COLLAB_SYNC);
    syncProtocol.writeUpdate(encoder, update);
    this.send(encoding.toUint8Array(encoder));
  };

  private onAwarenessUpdate = (
    {
      added,
      updated,
      removed,
    }: { added: number[]; updated: number[]; removed: number[] },
    origin: UpdateOrigin,
  ) => {
    if (origin === this || origin === "connection") return;
    const changed = [...added, ...updated, ...removed];
    const encoder = encoding.createEncoder();
    encoding.writeVarUint(encoder, COLLAB_AWARENESS);
    encoding.writeVarUint8Array(
      encoder,
      awarenessProtocol.encodeAwarenessUpdate(this.awareness, changed),
    );
    this.send(encoding.toUint8Array(encoder));
  };

  private onOnline = () => {
    if (this.socket || this.destroyed) return;
    if (this.retryTimer) clearTimeout(this.retryTimer);
    this.attempts = 0;
    this.connect();
  };

  destroy() {
    if (this.destroyed) return;
    this.destroyed = true;
    if (this.retryTimer) clearTimeout(this.retryTimer);
    window.removeEventListener("online", this.onOnline);
    awarenessProtocol.removeAwarenessStates(
      this.awareness,
      [this.doc.clientID],
      "local",
    );
    const socket = this.socket;
    this.socket = null;
    try {
      socket?.close(1000, "closed");
    } catch {}
    this.doc.off("update", this.onDocUpdate);
    this.awareness.off("update", this.onAwarenessUpdate);
    this.awareness.destroy();
  }
}

/**
 * A person's cursor colour. Awareness carries a `#rrggbb` key (the caret
 * extension refuses anything else), and every client draws that key in the
 * theme's own hue, so a cursor reads right in light and dark.
 */
const CARET_HUES = new Map([
  ["#3b82f6", "var(--blue)"],
  ["#a855f7", "var(--purple)"],
  ["#22c55e", "var(--green)"],
  ["#ef4444", "var(--red)"],
  ["#eab308", "var(--yellow)"],
]);
const CARET_KEYS = [...CARET_HUES.keys()];

/** A stable caret key for a person, from their name. */
export function caretColor(name: string): string {
  let hash = 0;
  for (const char of name) hash = (hash * 31 + char.charCodeAt(0)) | 0;
  return CARET_KEYS[Math.abs(hash) % CARET_KEYS.length] ?? "#3b82f6";
}

/** The theme colour to draw a caret key in. */
export function caretInk(key: string | undefined): string {
  return (key && CARET_HUES.get(key.toLowerCase())) || "var(--blue)";
}
