/**
 * Sparkle update feeds for native Mac builds.
 *
 *   GET /api/packages/clients/sparkle/<feed>/appcast.xml
 *   GET /api/packages/clients/sparkle/<feed>/<archive>.zip
 *
 * A native Mac app built with Sparkle 2 points SUFeedURL at the appcast and
 * installs the EdDSA-signed archives it lists. A release script writes both
 * into ~/.opensession/sparkle-feeds/<feed>/; this route only reads them.
 *
 * Like the Electron shell's Squirrel feed (os1-update.ts), these GETs are
 * exempt from the sign-in gate: Sparkle carries no cookies, the origin is
 * tailnet-only, and every archive is checked against the app's pinned EdDSA
 * key before it installs.
 */

import { join } from "path";
import { stateDir } from "../paths";
import type { RouteContext } from "./context";

const PREFIX = "/api/packages/clients/sparkle/";

/** Feed names and file names this route will serve, nothing with a path. */
const FEED_NAME = /^[a-z0-9][a-z0-9-]{0,63}$/;
const FILE_NAME = /^[A-Za-z0-9][A-Za-z0-9._-]{0,127}$/;

const CONTENT_TYPES: Record<string, string> = {
  xml: "application/xml; charset=utf-8",
  zip: "application/zip",
  delta: "application/octet-stream",
  html: "text/html; charset=utf-8",
  md: "text/markdown; charset=utf-8",
};

/** The feed and file a request names, or null when it is not a feed path. */
export function sparkleFeedFile(
  path: string,
): { feed: string; file: string } | null {
  if (!path.startsWith(PREFIX)) return null;
  const [feed, file, ...rest] = path.slice(PREFIX.length).split("/");
  if (rest.length || !feed || !file) return null;
  if (!FEED_NAME.test(feed) || !FILE_NAME.test(file) || file.includes(".."))
    return null;
  const ext = file.split(".").pop() ?? "";
  if (!(ext in CONTENT_TYPES)) return null;
  return { feed, file };
}

export function isSparkleFeedPath(path: string): boolean {
  return path.startsWith(PREFIX);
}

export async function handleSparkleFeedRoutes(
  ctx: RouteContext,
): Promise<Response | undefined> {
  const { req, path } = ctx;
  if (!isSparkleFeedPath(path)) return undefined;
  if (req.method !== "GET" && req.method !== "HEAD")
    return new Response("Method not allowed", { status: 405 });
  const named = sparkleFeedFile(path);
  if (!named) return new Response("Not found", { status: 404 });
  const file = Bun.file(
    join(stateDir("sparkle-feeds"), named.feed, named.file),
  );
  if (!(await file.exists())) return new Response("Not found", { status: 404 });
  const ext = named.file.split(".").pop() ?? "";
  return new Response(file, {
    headers: {
      "Content-Type": CONTENT_TYPES[ext]!,
      // The appcast and the latest-build alias change with every release.
      "Cache-Control": "no-cache",
    },
  });
}
