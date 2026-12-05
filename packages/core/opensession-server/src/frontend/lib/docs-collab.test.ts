/**
 * The browser end of co-editing against a socket the test plays the server
 * on: what the provider does when its connection drops, and when the server
 * ends it because its person may no longer use it.
 */

import { afterAll, describe, expect, test } from "bun:test";
import * as decoding from "lib0/decoding";
import * as encoding from "lib0/encoding";
import * as syncProtocol from "y-protocols/sync";
import * as Y from "yjs";
import {
  COLLAB_CONTROL,
  COLLAB_REVOKED,
  COLLAB_SYNC,
  type CollabControl,
} from "../../shared/docs/types";
import { DocsCollabProvider } from "./docs-collab";

const original = {
  window: globalThis.window,
  location: globalThis.location,
  WebSocket: globalThis.WebSocket,
};

/** What the server lets a connection in as: Ada's sign-in session, or a
 *  visitor while no sign-in is required. */
const ADA = "session-of-ada";
const VISITOR = "no-sign-in";

/** Every socket the provider opened, oldest first. */
const sockets: ServerSide[] = [];
const online = new Set<() => void>();

/** One connection, driven from the server's side. */
class ServerSide {
  static readonly OPEN = 1;
  readyState = 0;
  binaryType = "blob";
  onopen: (() => void) | null = null;
  onmessage: ((event: { data: ArrayBuffer }) => void) | null = null;
  onclose: ((event: { code: number }) => void) | null = null;
  /** What the browser sent on it. */
  readonly sent: Uint8Array[] = [];
  /** The page as the server holds it. */
  readonly room = new Y.Doc();

  constructor(readonly url: string) {
    sockets.push(this);
  }

  send(data: Uint8Array) {
    this.sent.push(data);
    const decoder = decoding.createDecoder(data);
    if (decoding.readVarUint(decoder) !== COLLAB_SYNC) return;
    const reply = encoding.createEncoder();
    encoding.writeVarUint(reply, COLLAB_SYNC);
    syncProtocol.readSyncMessage(decoder, reply, this.room, null);
    if (encoding.length(reply) > 1) this.deliver(reply);
  }

  close() {
    this.readyState = 3;
  }

  private deliver(encoder: encoding.Encoder) {
    const bytes = encoding.toUint8Array(encoder);
    this.onmessage?.({
      data: bytes.buffer.slice(
        bytes.byteOffset,
        bytes.byteOffset + bytes.byteLength,
      ),
    });
  }

  private control(message: CollabControl) {
    const encoder = encoding.createEncoder();
    encoding.writeVarUint(encoder, COLLAB_CONTROL);
    encoding.writeVarString(encoder, JSON.stringify(message));
    this.deliver(encoder);
  }

  /** Take the connection, before the gateway or the room said anything. */
  open() {
    this.readyState = ServerSide.OPEN;
    this.onopen?.();
  }

  /** Accept the connection: say what let it in, as the gateway does, then
   *  greet it and sync, as the room does. */
  accept(epoch: string, as = ADA) {
    if (this.readyState !== ServerSide.OPEN) this.open();
    this.control({ t: "admitted", as });
    this.control({ t: "hello", epoch });
    // And ask for whatever the browser has that the room does not.
    const ask = encoding.createEncoder();
    encoding.writeVarUint(ask, COLLAB_SYNC);
    syncProtocol.writeSyncStep1(ask, this.room);
    this.deliver(ask);
  }

  /** End it from the server, or the network. */
  drop(code: number) {
    this.readyState = 3;
    this.onclose?.({ code });
  }

  get text(): string {
    return this.room.getText("page").toString();
  }
}

Object.assign(globalThis, {
  window: {
    addEventListener: (_: string, listener: () => void) => online.add(listener),
    removeEventListener: (_: string, listener: () => void) =>
      online.delete(listener),
  },
  location: { protocol: "https:", host: "os.example.test" },
  WebSocket: ServerSide,
});

afterAll(() => {
  Object.assign(globalThis, original);
});

/** A page open and in sync, with a line typed that the server never took. */
function typedThenCutOff(code: number) {
  sockets.length = 0;
  const provider = new DocsCollabProvider("team", "Welcome.md");
  const first = sockets[0];
  first.accept("epoch-1");
  // The server stops taking frames, then the line is typed, then it ends.
  first.send = () => {};
  provider.doc.getText("page").insert(0, "Typed last.");
  first.drop(code);
  return { provider, first };
}

describe("A co-editing connection that ended", () => {
  test("comes back with what was typed when the network dropped it", async () => {
    const { provider } = typedThenCutOff(1006);
    await Bun.sleep(600);
    expect(sockets).toHaveLength(2);
    sockets[1].accept("epoch-1");
    expect(sockets[1].text).toBe("Typed last.");
    provider.destroy();
  });

  test("never comes back once the server revoked it, and offers nothing it held", async () => {
    const { provider, first } = typedThenCutOff(COLLAB_REVOKED);
    expect(provider.closed).toBe(true);
    expect(provider.status).toBe("offline");
    // Not after the retry delay, not when the browser comes back online,
    // and not when more is typed.
    await Bun.sleep(600);
    for (const listener of online) listener();
    provider.doc.getText("page").insert(0, "And more. ");
    await Bun.sleep(600);
    expect(sockets).toHaveLength(1);
    expect(first.text).toBe("");
  });

  test("offers nothing typed while it was down to a server that lets it back in as someone else", async () => {
    // Ada's connection drops, she types on, and before it is back sign-in
    // is turned off: the same page, the same room, but a visitor now.
    for (const as of [VISITOR, "session-of-bo"]) {
      const { provider } = typedThenCutOff(1006);
      let revoked = 0;
      provider.on("revoked", () => revoked++);
      await Bun.sleep(600);
      expect(sockets).toHaveLength(2);
      sockets[1].accept("epoch-1", as);
      expect(sockets[1].sent).toHaveLength(0);
      expect(sockets[1].text).toBe("");
      expect(revoked).toBe(1);
      expect(provider.closed).toBe(true);
      // And it stays away.
      await Bun.sleep(600);
      for (const listener of online) listener();
      expect(sockets).toHaveLength(2);
    }
  });

  test("sends nothing on a connection before the server said what let it in", () => {
    sockets.length = 0;
    const provider = new DocsCollabProvider("team", "Welcome.md");
    sockets[0].open();
    provider.doc.getText("page").insert(0, "Typed early.");
    expect(sockets[0].sent).toHaveLength(0);
    // Once it has, the sync carries what was typed in the meantime.
    sockets[0].accept("epoch-1");
    expect(sockets[0].text).toBe("Typed early.");
    provider.destroy();
  });

  test("says so, once, when the server revokes it", () => {
    sockets.length = 0;
    const provider = new DocsCollabProvider("team", "Welcome.md");
    let revoked = 0;
    provider.on("revoked", () => revoked++);
    sockets[0].accept("epoch-1");
    sockets[0].drop(COLLAB_REVOKED);
    expect(revoked).toBe(1);
    expect(provider.closed).toBe(true);
  });
});
