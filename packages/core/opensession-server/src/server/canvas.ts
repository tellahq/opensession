/**
 * A session's canvas: the board beside its chat, shared by everyone in the
 * session. It holds screenshots, live frames, notes and pinned comments as
 * plain items with a frame each; what an item's `kind` and `data` mean is the
 * client's business, so a new kind needs no server change.
 *
 * Clients change it with small operations and hear each other's over the
 * session's socket (`canvas_update`), so two people moving two notes never
 * overwrite one another. The last write wins on a single item. Kept as one
 * JSON file per session, written in order.
 */

import { mkdir, readFile, rename, rm, writeFile } from "fs/promises";
import { join } from "path";
import { stateDir } from "./paths";
import { broadcastToSession } from "./ws-hub";

export interface CanvasItem {
  id: string;
  /** What to draw, e.g. "shot", "note", "live". */
  kind: string;
  /** x, y, width and height, in canvas points. */
  frame: [number, number, number, number];
  /** Who put it there. */
  by?: string;
  data?: Record<string, unknown>;
}

export interface CanvasLink {
  id: string;
  from: string;
  to: string;
}

export interface CanvasComment {
  id: string;
  /** The item it is pinned to. */
  item: string;
  /** Where on the item, 0 to 1 across and down. */
  at: [number, number];
  by: string;
  text: string;
  createdAt?: string;
  replies?: { by: string; text: string; createdAt?: string }[];
}

export interface CanvasDocument {
  items: CanvasItem[];
  links: CanvasLink[];
  comments: CanvasComment[];
}

export type CanvasCollection = keyof CanvasDocument;

export type CanvasOp =
  | { op: "put"; in: CanvasCollection; value: { id: string } }
  | { op: "delete"; in: CanvasCollection; id: string };

export interface StoredCanvas {
  /** Goes up by one with every accepted batch. */
  rev: number;
  document: CanvasDocument;
}

const COLLECTIONS: CanvasCollection[] = ["items", "links", "comments"];
const MAX_OPS = 500;
const MAX_ENTRIES = 5_000;
const MAX_BYTES = 8 * 1024 * 1024;

export class CanvasError extends Error {}

export function emptyCanvas(): CanvasDocument {
  return { items: [], links: [], comments: [] };
}

function canvasPath(sessionId: string): string {
  if (!/^[A-Za-z0-9._-]+$/.test(sessionId) || /^\.+$/.test(sessionId))
    throw new CanvasError("Invalid session id");
  return join(stateDir("canvases"), `${sessionId}.json`);
}

function finite(value: unknown, length: number): boolean {
  return (
    Array.isArray(value) &&
    value.length === length &&
    value.every((part) => typeof part === "number" && Number.isFinite(part))
  );
}

/** Checks a batch from a client before any of it is applied. */
export function parseCanvasOps(value: unknown): CanvasOp[] {
  if (!Array.isArray(value) || !value.length)
    throw new CanvasError("ops must be a list");
  if (value.length > MAX_OPS)
    throw new CanvasError(`Send at most ${MAX_OPS} changes at a time`);
  return value.map((raw) => {
    const op = raw as {
      op?: unknown;
      in?: unknown;
      id?: unknown;
      value?: Record<string, unknown>;
    } | null;
    const collection = COLLECTIONS.find((name) => name === op?.in);
    if (!op || !collection)
      throw new CanvasError("Each change names items, links or comments");
    if (op.op === "delete") {
      if (typeof op.id !== "string" || !op.id)
        throw new CanvasError("A delete needs an id");
      return { op: "delete", in: collection, id: op.id };
    }
    const entry = op.value;
    if (op.op !== "put" || !entry || typeof entry !== "object")
      throw new CanvasError("A change is a put with a value, or a delete");
    if (typeof entry.id !== "string" || !entry.id || entry.id.length > 200)
      throw new CanvasError("Each entry needs an id");
    if (collection === "items") {
      if (typeof entry.kind !== "string" || !entry.kind)
        throw new CanvasError(`Item ${entry.id} needs a kind`);
      if (!finite(entry.frame, 4))
        throw new CanvasError(`Item ${entry.id} needs a frame`);
    } else if (collection === "links") {
      if (typeof entry.from !== "string" || typeof entry.to !== "string")
        throw new CanvasError(`Link ${entry.id} needs two ends`);
    } else {
      if (
        entry.replies !== undefined &&
        !(
          Array.isArray(entry.replies) &&
          entry.replies.every(
            (reply) =>
              typeof reply?.by === "string" && typeof reply.text === "string",
          )
        )
      )
        throw new CanvasError(
          `A reply to ${entry.id} needs words and an author`,
        );
      if (typeof entry.item !== "string" || !finite(entry.at, 2))
        throw new CanvasError(`Comment ${entry.id} needs a place`);
      if (typeof entry.text !== "string" || typeof entry.by !== "string")
        throw new CanvasError(`Comment ${entry.id} needs words and an author`);
    }
    return {
      op: "put",
      in: collection,
      value: entry as { id: string },
    };
  });
}

type CanvasReply = NonNullable<CanvasComment["replies"]>[number];

/** What `user` may change in a comment: their own words, and where the pin is.
 *  What others wrote stays as it is stored. */
function signComment(
  sent: CanvasComment,
  stored: CanvasComment | undefined,
  user: string,
): CanvasComment {
  const said = [...(sent.replies ?? [])];
  const take = (reply: CanvasReply) => {
    const at = said.findIndex(
      (one) =>
        one.text === reply.text && (one.by === reply.by || reply.by === user),
    );
    if (at >= 0) said.splice(at, 1);
    return at >= 0;
  };
  const kept = (stored?.replies ?? []).filter(
    // Not sending someone else's reply does not remove it.
    (reply) => take(reply) || reply.by !== user,
  );
  const replies = [...kept, ...said.map((reply) => ({ ...reply, by: user }))];
  const { replies: _, ...rest } = sent;
  return {
    ...rest,
    by: stored?.by ?? user,
    text: stored && stored.by !== user ? stored.text : sent.text,
    ...(replies.length || sent.replies ? { replies } : {}),
  };
}

/** Puts the name of the person asking on what they add, whatever name the
 *  client sent. Notes are edited together and keep who placed them. */
export function signCanvasOps(
  document: CanvasDocument,
  ops: CanvasOp[],
  user: string,
): CanvasOp[] {
  let current = document;
  return ops.map((op) => {
    let signed = op;
    if (op.op === "put" && op.in === "comments")
      signed = {
        ...op,
        value: signComment(
          op.value as CanvasComment,
          current.comments.find((one) => one.id === op.value.id),
          user,
        ),
      };
    else if (op.op === "put" && op.in === "items") {
      const { by, ...item } = op.value as CanvasItem;
      const stored = current.items.find((one) => one.id === item.id);
      const author = stored ? stored.by : by === undefined ? undefined : user;
      signed = {
        ...op,
        value:
          author === undefined ? item : ({ ...item, by: author } as CanvasItem),
      };
    }
    current = applyCanvasOps(current, [signed]);
    return signed;
  });
}

/** Applies a batch. Deleting an item takes its links and comments along. */
export function applyCanvasOps(
  document: CanvasDocument,
  ops: CanvasOp[],
): CanvasDocument {
  const next: Record<CanvasCollection, { id: string }[]> = {
    items: [...document.items],
    links: [...document.links],
    comments: [...document.comments],
  };
  for (const op of ops) {
    const list = next[op.in];
    const id = op.op === "put" ? op.value.id : op.id;
    const at = list.findIndex((entry) => entry.id === id);
    if (op.op === "put") {
      if (at < 0) list.push(op.value);
      else list[at] = op.value;
      continue;
    }
    if (at >= 0) list.splice(at, 1);
    if (op.in === "items") {
      next.links = (next.links as CanvasLink[]).filter(
        (link) => link.from !== id && link.to !== id,
      );
      next.comments = (next.comments as CanvasComment[]).filter(
        (comment) => comment.item !== id,
      );
    }
  }
  return next as unknown as CanvasDocument;
}

export async function readCanvas(sessionId: string): Promise<StoredCanvas> {
  try {
    return JSON.parse(
      await readFile(canvasPath(sessionId), "utf-8"),
    ) as StoredCanvas;
  } catch (error) {
    if ((error as NodeJS.ErrnoException)?.code !== "ENOENT") throw error;
    return { rev: 0, document: emptyCanvas() };
  }
}

export async function writeCanvas(
  sessionId: string,
  canvas: StoredCanvas,
): Promise<void> {
  const path = canvasPath(sessionId);
  const text = JSON.stringify(canvas);
  if (text.length > MAX_BYTES) throw new CanvasError("This canvas is full");
  await mkdir(stateDir("canvases"), { recursive: true });
  const temp = `${path}.${crypto.randomUUID()}.tmp`;
  await writeFile(temp, text, { mode: 0o600 });
  await rename(temp, path);
}

const writes = new Map<string, Promise<unknown>>();

/** One batch at a time per session, then tells everyone else in it. With a
 *  `user`, what they add carries that name (signCanvasOps). */
export function changeCanvas(
  sessionId: string,
  sent: CanvasOp[],
  from: { user?: string; clientId?: string } = {},
): Promise<{ rev: number }> {
  const before = writes.get(sessionId) ?? Promise.resolve();
  const change = before
    .catch(() => {})
    .then(async () => {
      const current = await readCanvas(sessionId);
      const ops = from.user
        ? signCanvasOps(current.document, sent, from.user)
        : sent;
      const document = applyCanvasOps(current.document, ops);
      if (COLLECTIONS.some((name) => document[name].length > MAX_ENTRIES))
        throw new CanvasError("This canvas is full");
      const rev = current.rev + 1;
      await writeCanvas(sessionId, { rev, document });
      broadcastToSession(sessionId, {
        type: "canvas_update",
        sessionId,
        rev,
        ops,
        ...(from.user ? { user: from.user } : {}),
        ...(from.clientId ? { clientId: from.clientId } : {}),
      });
      return { rev };
    });
  writes.set(sessionId, change);
  void change
    .catch(() => {})
    .then(() => {
      if (writes.get(sessionId) === change) writes.delete(sessionId);
    });
  return change;
}

export async function deleteCanvas(sessionId: string): Promise<void> {
  await rm(canvasPath(sessionId), { force: true });
}
