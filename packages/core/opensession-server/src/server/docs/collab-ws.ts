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
 * Sign-in is checked again for as long as the socket lives. Someone taken
 * off the team with a page open is refused every new request, and this
 * socket would otherwise go on carrying their edits in and their
 * teammates' out: before a frame goes either way, the person it was
 * opened for is looked up again, as the app's own socket does on every
 * message, and the socket closes if they may no longer use it.
 */

import { randomUUID } from "node:crypto";
import { getConfigAsync } from "../config";
import { githubReconnectRequired } from "../github-auth";
import { docsViewer } from "../routes/docs";
import {
  crossSiteViolation,
  refreshWebIdentity,
  webAuthRequired,
  type WebIdentity,
} from "../web-auth";
import { isPagePath, normalizeDocPath } from "../../shared/docs/paths";
import type { DocsAuthor, DocsPagePin } from "../../shared/docs/types";
import { docs } from "./client";

export const DOCS_COLLAB_PATH = "/api/docs/collab";

interface DocsCollabData {
  docsCollab: {
    connId: string;
    space: string;
    path: string;
    user: DocsAuthor;
    pin?: DocsPagePin;
    /** Who signed in to open it; absent when no sign-in was required. */
    identity?: WebIdentity;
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
  const viewer = docsViewer({ authUser });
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
        ...(authUser ? { identity: authUser } : {}),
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
 * in the page's room; true when it was closed. The check is the one the
 * app's socket makes (ws-handlers.ts): still on the team, under the sign-in
 * they opened it with, and not asked to connect GitHub again; and for a
 * socket opened with no sign-in, that none is required still.
 */
function closeRevoked(
  ws: CollabWs,
  collab: DocsCollabData["docsCollab"],
): boolean {
  if (collab.revoked) return true;
  let reason: string | null = null;
  if (!collab.identity) {
    // Opened when nobody had to sign in. Sign-in can be turned on in
    // Settings while the page is open, and a visitor is then refused
    // here as on any new request.
    if (webAuthRequired()) reason = "Sign-in required";
  } else {
    const identity = refreshWebIdentity(collab.identity);
    if (!identity) reason = "Roster membership changed";
    else if (!identity.automation && githubReconnectRequired(identity.login))
      reason = "GitHub reconnect required";
  }
  if (!reason) return false;
  collab.revoked = true;
  docs.collabClose(collab.connId);
  try {
    ws.close(4001, reason);
  } catch {}
  return true;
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
  step: () => void,
  fresh: boolean,
) {
  const config = fresh ? getConfigAsync().catch(() => undefined) : undefined;
  collab.lane = (collab.lane ?? Promise.resolve()).then(async () => {
    await config;
    try {
      step();
    } catch {}
  });
}

export function docsCollabOpen(ws: CollabWs): boolean {
  const collab = collabOf(ws);
  if (!collab) return false;
  if (closeRevoked(ws, collab)) return true;
  docs.collabOpen(
    collab.connId,
    // What the room sends is checked on its way out as well.
    {
      send: (data) =>
        inTurn(
          collab,
          () => {
            if (!closeRevoked(ws, collab)) ws.send(data);
          },
          true,
        ),
      close: (code, reason) =>
        inTurn(collab, () => ws.close(code, reason), false),
    },
    collab.space,
    collab.path,
    collab.user,
    collab.pin,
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
    () => {
      if (closeRevoked(ws, collab) || !data) return;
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
