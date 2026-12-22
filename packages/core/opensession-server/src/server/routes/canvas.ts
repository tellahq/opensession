/**
 * A session's canvas (canvas.ts):
 *
 * - GET  /api/sessions/:id/canvas   { rev, document }
 * - POST /api/sessions/:id/canvas   { ops, clientId? }   change it
 */

import {
  CanvasError,
  changeCanvas,
  parseCanvasOps,
  readCanvas,
} from "../canvas";
import { findSessionAsync } from "../session-cache";
import { requestUser, type RouteContext } from "./context";

const CANVAS = /^\/api\/sessions\/([^/]+)\/canvas$/;

export async function handleCanvasRoutes(
  ctx: RouteContext,
): Promise<Response | undefined> {
  const { req, path } = ctx;
  const match = path.match(CANVAS);
  if (!match || (req.method !== "GET" && req.method !== "POST"))
    return undefined;
  const session = await findSessionAsync(decodeURIComponent(match[1]!));
  if (!session)
    return Response.json({ error: "Session not found" }, { status: 404 });
  if (req.method === "GET") return Response.json(await readCanvas(session.id));
  const body = (await req.json().catch(() => null)) as {
    ops?: unknown;
    user?: unknown;
    clientId?: unknown;
  } | null;
  try {
    return Response.json(
      await changeCanvas(session.id, parseCanvasOps(body?.ops), {
        user: requestUser(ctx, body?.user) || undefined,
        ...(typeof body?.clientId === "string"
          ? { clientId: body.clientId.slice(0, 100) }
          : {}),
      }),
    );
  } catch (error) {
    if (error instanceof CanvasError)
      return Response.json({ error: error.message }, { status: 400 });
    throw error;
  }
}
