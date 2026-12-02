import { stringAttr, awarenessUser } from "./docs-editor/attrs";
import { caretInk, DocsCollabProvider, type CollabStatus } from "./docs-collab";
import type { DocsPagePin } from "../../shared/docs/types";

/** Someone else on the page, for the faces in its header. */
export interface DocsViewer {
  clientId: number;
  name: string;
  color: string;
}

/** What a page shows about its live connection. A new object on every
 *  change, so it can be read with useSyncExternalStore. */
export interface DocsPageSnapshot {
  provider: DocsCollabProvider | null;
  /** Bumped when the server's copy restarted: the editor starts over. */
  generation: number;
  status: CollabStatus;
  /** Edits not yet saved by the server. */
  unsaved: boolean;
  /** The first sync finished: the page has its content. */
  synced: boolean;
  viewers: DocsViewer[];
  /** The page's frontmatter as text (icon, and anything else kept). */
  frontmatter: string | null;
  /** Why the page cannot be edited any more (trashed, or an error). */
  gone: string | null;
}

const IDLE: DocsPageSnapshot = {
  provider: null,
  generation: 0,
  status: "connecting",
  unsaved: false,
  synced: false,
  viewers: [],
  frontmatter: null,
  gone: null,
};

/**
 * One page's live connection, shared by whoever shows the page. It
 * connects on its first subscriber and closes a tick after its last one
 * leaves, so a rename (the same page under a new path) keeps it. It
 * follows the page when it moves, and starts over when the server's copy
 * restarted.
 */
export class DocsPageSession {
  private snapshot: DocsPageSnapshot = IDLE;
  private readonly listeners = new Set<() => void>();
  private detach: (() => void) | null = null;
  private closeTimer: ReturnType<typeof setTimeout> | null = null;
  /** Told when the server moved the page, with its new path. */
  private readonly movedHandlers = new Set<(path: string) => void>();
  closed = false;

  constructor(
    readonly space: string,
    private initialPath: string,
    private pin?: DocsPagePin,
  ) {}

  /** Open this page as it was written from now on (see DocsPagePin), also
   *  when it was first opened by its path alone. */
  pinTo(pin: DocsPagePin) {
    if (this.pin) return;
    this.pin = pin;
    if (this.snapshot.provider) this.snapshot.provider.pin = pin;
  }

  /** The page's path now, which a move changes. */
  get path(): string {
    return this.snapshot.provider?.path ?? this.initialPath;
  }

  getSnapshot = (): DocsPageSnapshot => this.snapshot;

  /**
   * Listen for changes; `onMoved` hears where the page went when the
   * server moves it. The first subscriber connects.
   */
  subscribe(listener: () => void, onMoved?: (path: string) => void) {
    this.listeners.add(listener);
    if (onMoved) this.movedHandlers.add(onMoved);
    if (this.closeTimer) {
      clearTimeout(this.closeTimer);
      this.closeTimer = null;
    }
    if (!this.detach && !this.closed) this.connect(this.snapshot.generation);
    return () => {
      this.listeners.delete(listener);
      if (onMoved) this.movedHandlers.delete(onMoved);
      if (this.listeners.size) return;
      this.closeTimer = setTimeout(() => this.close(), 0);
    };
  }

  private update(next: Partial<DocsPageSnapshot>) {
    const merged = { ...this.snapshot, ...next };
    const was = this.snapshot;
    if (
      merged.provider === was.provider &&
      merged.generation === was.generation &&
      merged.status === was.status &&
      merged.unsaved === was.unsaved &&
      merged.synced === was.synced &&
      viewersKey(merged.viewers) === viewersKey(was.viewers) &&
      merged.frontmatter === was.frontmatter &&
      merged.gone === was.gone
    )
      return;
    this.snapshot = merged;
    for (const listener of this.listeners) listener();
  }

  /** Nothing connected and nobody listening: safe to forget. */
  get idle(): boolean {
    return !this.detach && !this.listeners.size && !this.closeTimer;
  }

  /** The page this session was opened as, if pinned. */
  get pinned(): DocsPagePin | undefined {
    return this.pin;
  }

  private connect(generation: number) {
    // A pin handed over by Open is used once, by the session it opened.
    const handed = handedPins.get(pinKey(this.space, this.initialPath));
    if (handed && this.pin && samePin(handed, this.pin))
      handedPins.delete(pinKey(this.space, this.initialPath));
    const provider = new DocsCollabProvider(this.space, this.path, this.pin);
    const meta = provider.doc.getMap("meta");
    const readMeta = () =>
      this.update({
        frontmatter: stringAttr.parse(meta.get("frontmatter") ?? null),
      });
    const readViewers = () => {
      const viewers: DocsViewer[] = [];
      provider.awareness.getStates().forEach((state, clientId) => {
        const who = awarenessUser.parse(state);
        if (clientId === provider.doc.clientID || !who?.name) return;
        viewers.push({ clientId, name: who.name, color: caretInk(who.color) });
      });
      this.update({ viewers });
    };
    const readUnsaved = () => this.update({ unsaved: provider.unsaved });
    meta.observe(readMeta);
    provider.awareness.on("change", readViewers);
    provider.doc.on("update", readUnsaved);
    const offs = [
      provider.on("status", (status) =>
        this.update(
          status === "synced" ? { status, synced: true } : { status },
        ),
      ),
      provider.on("saved", () => this.update({ unsaved: false })),
      provider.on("moved", (path) => {
        for (const handler of this.movedHandlers) handler(path);
      }),
      provider.on("removed", () =>
        this.update({ gone: "This page was moved to the trash." }),
      ),
      provider.on("error", (message) => this.update({ gone: message })),
      provider.on("reset", () => {
        // The server's copy restarted: a new connection and a new editor.
        this.detach?.();
        this.connect(this.snapshot.generation + 1);
      }),
    ];
    this.detach = () => {
      meta.unobserve(readMeta);
      provider.awareness.off("change", readViewers);
      provider.doc.off("update", readUnsaved);
      for (const off of offs) off();
      provider.destroy();
      this.detach = null;
    };
    this.update({
      ...IDLE,
      provider,
      generation,
      status: provider.status,
      synced: provider.status === "synced",
    });
    readMeta();
  }

  private close() {
    this.closeTimer = null;
    if (this.listeners.size) return;
    this.detach?.();
    this.closed = true;
    sessions.delete(this);
  }
}

const sessions = new Set<DocsPageSession>();

/** Awareness changes with every cursor move; the faces only with who. */
function viewersKey(viewers: DocsViewer[]): string {
  return viewers.map((v) => `${v.clientId}:${v.name}:${v.color}`).join("|");
}

/** Pins Open hands to the Docs page it opens (handOffPin), by space and
 *  path, until that page's session connects with it. */
const handedPins = new Map<string, DocsPagePin>();

function pinKey(space: string, path: string): string {
  return `${space}\u0000${path}`;
}

function samePin(a: DocsPagePin, b: DocsPagePin): boolean {
  return a.path === b.path && a.version === b.version;
}

/**
 * Open the page at `path` in Docs as the pinned page: the session the Docs
 * page makes there connects with the pin, so it opens the page this pin
 * names even if another page took the path since, and follows it if it
 * moved.
 */
export function handOffPin(space: string, path: string, pin: DocsPagePin) {
  handedPins.set(pinKey(space, path), pin);
}

/**
 * The live session for a page: the one already showing it (also after it
 * moved there), or a new one that connects once something subscribes.
 */
export function docsPageSession(
  space: string,
  path: string,
  pin?: DocsPagePin,
): DocsPageSession {
  const handed = pin ? undefined : handedPins.get(pinKey(space, path));
  pin ??= handed;
  for (const session of sessions) {
    if (
      !session.closed &&
      session.space === space &&
      session.path === path &&
      // A page that is gone stays gone: another page at its path later is
      // a new session.
      !session.getSnapshot().gone &&
      // Pinned to another write: it may be another page that held this
      // path, so it is shared only once it is known to be this one.
      !(pin && session.pinned && !samePin(pin, session.pinned))
    ) {
      if (pin) session.pinTo(pin);
      if (handed && session.pinned && samePin(handed, session.pinned))
        handedPins.delete(pinKey(space, path));
      return session;
    }
    // One a render made but never showed holds nothing; let it go.
    if (session.idle) sessions.delete(session);
  }
  const session = new DocsPageSession(space, path, pin);
  sessions.add(session);
  return session;
}
