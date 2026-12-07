/**
 * The WebSocket that carries a page's live co-editing session:
 * /api/docs/collab?space=<space>&path=<page>. The request already passed
 * the API sign-in gate; this checks the space, then relays binary frames
 * between the socket and the page's room on the docs worker.
 *
 * A browser opens a WebSocket from any site without CORS, and a deployment
 * without sign-in has no cookie to gate it, so a cross-site upgrade is
 * refused here as well as by the gateway's guard.
 *
 * Sign-in is checked again for as long as the socket lives. Someone who
 * signs out, or is taken off the team, with a page open is refused every
 * new request, and this socket would otherwise go on carrying their edits
 * in and their teammates' out. So the socket keeps the sign-in session it
 * was opened under, and before a frame goes either way that session is
 * looked up again, as a new request's would be; the socket closes once it
 * no longer stands, and when sign-in itself is turned on or off.
 */

import { createHash, randomUUID } from "node:crypto";
import * as encoding from "lib0/encoding";
import { getConfigAsync } from "../config";
import { githubReconnectRequired } from "../github-auth";
import { docsViewer } from "../routes/docs";
import {
  crossSiteViolation,
  resolveWebSession,
  webAuthRequired,
  webAuthToken,
  type WebIdentity,
} from "../web-auth";
import { isPagePath, normalizeDocPath } from "../../shared/docs/paths";
import {
  COLLAB_CONTROL,
  COLLAB_REVOKED,
  type CollabControl,
  type DocsAuthor,
  type DocsPagePin,
} from "../../shared/docs/types";
import { docs } from "./client";

export const DOCS_COLLAB_PATH = "/api/docs/collab";

interface DocsCollabData {
  docsCollab: {
    connId: string;
    space: string;
    path: string;
    user: DocsAuthor;
    pin?: DocsPagePin;
    /** The sign-in session that let its person in; absent when it was
     *  opened while no sign-in was required. */
    session?: string;
    /** The last thing queued on this socket; see `inTurn`. */
    lane?: Promise<void>;
    /** Closed here because its person may no longer use it. */
    revoked?: boolean;
  };
}

function collabOf(ws: { data?: unknown }): DocsCollabData["docsCollab"] | null {
  const data = ws.data as Partial<DocsCollabData> | undefined;
  return data?.docsCollab ?? null;
}

export function handleDocsCollabUpgrade(
  req: Request,
  url: URL,
  server: { upgrade(req: Request, opts?: { data?: unknown }): boolean },
  authUser: WebIdentity | null | undefined,
): Response | undefined {
  const violation = crossSiteViolation(req);
  if (violation)
    return new Response(`Cross-site request rejected (${violation})`, {
      status: 403,
    });
  // The gateway decided who is asking a moment ago. Sign-in may have been
  // turned on or off since: someone it let in under a session is nobody
  // once sign-in is off, and a visitor it let in needs one once it is on.
  // The socket keeps the session that let its person in, and is refused
  // here when that is no longer how anyone gets in.
  const session = authUser ? webAuthToken(req) : null;
  const viewer =
    Boolean(session) === webAuthRequired() ? docsViewer({ authUser }) : null;
  if (!viewer) return new Response("Sign in to use Docs.", { status: 401 });
  const space = url.searchParams.get("space") ?? "";
  if (!viewer.spaces.includes(space))
    return new Response("Space not found.", { status: 404 });
  let path: string;
  // A page opened as it was written (`pinPath` in commit `pinVersion`):
  // the worker opens that page wherever it is now, never a later page at
  // its old path.
  let pin: DocsPagePin | undefined;
  try {
    path = normalizeDocPath(url.searchParams.get("path") ?? "");
    const pinPath = url.searchParams.get("pinPath");
    const pinVersion = url.searchParams.get("pinVersion");
    if (pinPath && pinVersion)
      pin = { path: normalizeDocPath(pinPath), version: pinVersion };
  } catch {
    return new Response("Bad path.", { status: 400 });
  }
  // Only Markdown pages are edited live, as over HTTP: any other file in
  // the space (its .gitignore, an attachment) is not a document.
  if (!isPagePath(path) || (pin && !isPagePath(pin.path)))
    return new Response("Not a page.", { status: 400 });
  const upgraded = server.upgrade(req, {
    data: {
      docsCollab: {
        connId: randomUUID(),
        space,
        path,
        user: viewer.author,
        pin,
        ...(session ? { session } : {}),
      },
    } satisfies DocsCollabData,
  });
  if (!upgraded)
    return new Response("WebSocket upgrade failed", { status: 400 });
  return undefined;
}

type CollabWs = {
  data?: unknown;
  send(data: Uint8Array): unknown;
  close(code?: number, reason?: string): unknown;
};

/**
 * Close a socket whose person may no longer use it, and give up its place
 * in the page's room; true when it was closed.
 *
 * A socket stands only while a new request from the same browser would be
 * let into the same space as the same person. Under sign-in that is as
 * long as its session does: not signed out or expired, its person still
 * on the team under the sign-in they opened it with, and not asked to
 * connect GitHub again. And it is only for as long as sign-in stays as it
 * was when the socket opened. Turned on, a socket opened by a visitor has
 * no session. Turned off, nobody is the person a session named any more:
 * a new request would get the space everyone shares, not their Private
 * one, so a socket still open on it closes too.
 */
async function closeRevoked(
  ws: CollabWs,
  collab: DocsCollabData["docsCollab"],
): Promise<boolean> {
  if (collab.revoked) return true;
  let reason: string | null = null;
  if (webAuthRequired() !== Boolean(collab.session)) {
    reason = collab.session ? "Sign-in turned off" : "Sign-in required";
  } else if (collab.session) {
    const identity = await resolveWebSession(collab.session);
    if (!identity) reason = "Sign-in ended";
    else if (!identity.automation && githubReconnectRequired(identity.login))
      reason = "GitHub reconnect required";
  }
  if (!reason) return false;
  collab.revoked = true;
  docs.collabClose(collab.connId);
  try {
    ws.close(COLLAB_REVOKED, reason);
  } catch {}
  return true;
}

/**
 * What let a socket in, as a value its browser can compare and learn
 * nothing from: one per sign-in session, and one shared by every visitor
 * while no sign-in is required. A browser that reconnects holding edits
 * made while it was cut off offers them only when this is unchanged, so
 * what one person typed is never saved as someone else's, or as nobody's,
 * after a sign-out, another sign-in or a change of sign-in in between.
 * It is derived, not stored, so it survives a restart of the server.
 */
function admittedAs(session: string | undefined): string {
  return createHash("sha256")
    .update(`docs-collab-admission:${session ?? ""}`)
    .digest("hex")
    .slice(0, 32);
}

function control(message: CollabControl): Uint8Array {
  const encoder = encoding.createEncoder();
  encoding.writeVarUint(encoder, COLLAB_CONTROL);
  encoding.writeVarString(encoder, JSON.stringify(message));
  return encoding.toUint8Array(encoder);
}

/**
 * Do one thing on a socket after everything queued on it before, so frames
 * keep their order and a close never overtakes the frame sent ahead of it.
 *
 * A frame also waits for the configuration to be read again from the
 * moment it arrived (`fresh`), as each message on the app's socket does:
 * the copy in memory can be a moment behind a roster edited on disk, and
 * that moment is one frame to or from someone already removed. Frames that
 * arrive together share a single read.
 */
function inTurn(
  collab: DocsCollabData["docsCollab"],
  step: () => void | Promise<void>,
  fresh: boolean,
) {
  const config = fresh ? getConfigAsync().catch(() => undefined) : undefined;
  collab.lane = (collab.lane ?? Promise.resolve()).then(async () => {
    await config;
    try {
      await step();
    } catch {}
  });
}

export function docsCollabOpen(ws: CollabWs): boolean {
  const collab = collabOf(ws);
  if (!collab) return false;
  inTurn(
    collab,
    async () => {
      if (await closeRevoked(ws, collab)) return;
      // Before anything from the room: what the socket was let in as.
      ws.send(control({ t: "admitted", as: admittedAs(collab.session) }));
      docs.collabOpen(
        collab.connId,
        // What the room sends is checked on its way out as well.
        {
          send: (data) =>
            inTurn(
              collab,
              async () => {
                if (!(await closeRevoked(ws, collab))) ws.send(data);
              },
              true,
            ),
          close: (code, reason) =>
            inTurn(collab, () => void ws.close(code, reason), false),
        },
        collab.space,
        collab.path,
        collab.user,
        collab.pin,
      );
    },
    true,
  );
  return true;
}

export function docsCollabMessage(
  ws: CollabWs,
  message: string | Uint8Array,
): boolean {
  const collab = collabOf(ws);
  if (!collab) return false;
  // Copied now: the frame is passed on after this handler has returned.
  const data = typeof message === "string" ? null : new Uint8Array(message);
  inTurn(
    collab,
    async () => {
      if ((await closeRevoked(ws, collab)) || !data) return;
      docs.collabMessage(collab.connId, data);
    },
    true,
  );
  return true;
}

export function docsCollabClose(ws: CollabWs): boolean {
  const collab = collabOf(ws);
  if (!collab) return false;
  inTurn(collab, () => docs.collabClose(collab.connId), false);
  return true;
}
