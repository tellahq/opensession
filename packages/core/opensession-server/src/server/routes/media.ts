/**
 * Inline media streaming for OPENSESSION_VIDEO markers + composer-upload downloads.
 *
 * Extracted verbatim from the opensession.ts fetch chain. Every handler
 * returns a Response for a matched route or undefined to fall through to the
 * next handler (see routes/index.ts for the dispatch order).
 */

import { join } from "node:path";
import type { RouteContext } from "./context";
import { demoDatasetDir } from "../demo/account/dataset";
import { demoRoot } from "../demo/account/pr-host";
import { resolveUserAttachment } from "../gh-attachments";
import { isWithinUploads, UPLOADS_DIR } from "../uploads";
import { resolveLegacySessionsPath } from "../paths";
import { getRepo } from "../worktree";
const HOME = process.env.HOME || "";

/** `<scratch root>/<session id>/.../<name>`: a file in a session's scratch
 *  dir (session-scratch.ts), whichever root the host uses. */
const SCRATCH_FILE_RE =
  /\/session-scratch\/([A-Za-z0-9._-]+)\/(?:.*\/)?([^/]+)$/;

/**
 * Where a scratch file that is gone may still be kept. Scratch is swept a
 * week after a session goes idle, which took every screenshot its messages
 * showed with it. A picture the session also put in its walkthrough was
 * copied out first (walkthrough.ts stageMedia, under the same sanitized
 * name), so a message pointing at the scratch original can show that copy.
 */
export function keptScratchCopy(mediaPath: string): string | null {
  const m = SCRATCH_FILE_RE.exec(mediaPath);
  if (!m || m[1] === "." || m[1] === "..") return null;
  const name = m[2]!.replace(/[^\w. -]/g, "_");
  return `${UPLOADS_DIR}/walkthrough/${m[1]}/${name}`;
}

export async function handleMediaRoutes(
  ctx: RouteContext,
): Promise<Response | undefined> {
  const { req, url, path, publicPrefix } = ctx;

  // Stream a local media file referenced by a `OPENSESSION_VIDEO:` marker in a
  // tool's output, so the session viewer can play it inline (tools can't return
  // video blocks the way Read returns images). Path-scoped: absolute path under
  // /tmp or the service user's home, no traversal, known media extension. Range-enabled
  // so the <video> scrubber can seek.
  if (path === "/media" && req.method === "GET") {
    // Records written before the session store was renamed carry absolute
    // paths under its old name, and the URLs built from them outlive the
    // rename in PR descriptions and old transcripts — so resolve those onto
    // the active store before anything else looks at the path.
    const mediaPath = await resolveLegacySessionsPath(
      url.searchParams.get("path") || "",
    );
    const mediaTypes: Record<string, string> = {
      ".mp4": "video/mp4",
      ".webm": "video/webm",
      ".mov": "video/quicktime",
      ".png": "image/png",
      ".jpg": "image/jpeg",
      ".jpeg": "image/jpeg",
      ".gif": "image/gif",
      ".webp": "image/webp",
      ".svg": "image/svg+xml",
    };
    const ext = mediaPath.slice(mediaPath.lastIndexOf(".")).toLowerCase();
    const uploaded = await isWithinUploads(mediaPath);
    // The state dir, and the uploads in it, may live outside the home the
    // server runs with (OPENSESSION_STATE_DIR).
    const scoped =
      uploaded ||
      // The same goes for the pictures a demo account brings.
      (!!demoDatasetDir() &&
        mediaPath.startsWith(join(demoRoot(), "media") + "/")) ||
      mediaPath.startsWith("/tmp/") ||
      (!!HOME && mediaPath.startsWith(`${HOME}/`));
    // Non-media extensions are servable ONLY from the composer-uploads dir
    // (as a download) — anything wider would make this a read-any-file-on-
    // the-box endpoint (tokens live in dotfiles and json configs).
    const isUploadDownload = !mediaTypes[ext] && uploaded;
    if (
      !mediaPath.startsWith("/") ||
      mediaPath.includes("..") ||
      !scoped ||
      (!mediaTypes[ext] && !isUploadDownload)
    ) {
      return new Response("forbidden", { status: 403 });
    }
    let file = Bun.file(mediaPath);
    if (!(await file.exists())) {
      const kept = mediaTypes[ext] ? keptScratchCopy(mediaPath) : null;
      const copy = kept ? Bun.file(kept) : null;
      if (!copy || !(await copy.exists()))
        return new Response("not found", { status: 404 });
      file = copy;
    }

    const type = mediaTypes[ext] || "application/octet-stream";
    const size = file.size;
    const range = req.headers.get("range");
    // ?download=1 saves the file instead of playing it inline, the same way
    // the session-assets route spells it. The lightbox's Download links
    // straight here, so the browser saves the file under its own name — a
    // plain <a download> is honoured by Safari, the iOS PWA and the desktop
    // shell alike, none of which reliably save a blob: URL built in JS.
    const asAttachment = isUploadDownload || !!url.searchParams.get("download");
    const baseHeaders: Record<string, string> = {
      "Content-Type": type,
      "Accept-Ranges": "bytes",
      "Cache-Control": "private, max-age=60",
      // An SVG is a document that can carry script. Inside an <img> it never
      // runs, but opening this URL in a tab would run it on our origin, so
      // the response is sandboxed into an opaque origin with no script.
      ...(ext === ".svg"
        ? {
            "Content-Security-Policy":
              "default-src 'none'; style-src 'unsafe-inline'; img-src data:; sandbox",
            "X-Content-Type-Options": "nosniff",
          }
        : {}),
      ...(asAttachment
        ? {
            "Content-Disposition": `attachment; filename="${mediaPath
              .split("/")
              .pop()
              ?.replace(/[^\w. -]/g, "_")}"`,
          }
        : {}),
    };
    if (range) {
      const m = range.match(/bytes=(\d*)-(\d*)/);
      let start = m && m[1] ? parseInt(m[1], 10) : 0;
      let end = m && m[2] ? parseInt(m[2], 10) : size - 1;
      if (Number.isNaN(start) || start < 0) start = 0;
      if (Number.isNaN(end) || end >= size) end = size - 1;
      if (start > end) {
        return new Response("range not satisfiable", {
          status: 416,
          headers: { "Content-Range": `bytes */${size}` },
        });
      }
      return new Response(file.slice(start, end + 1), {
        status: 206,
        headers: {
          ...baseHeaders,
          "Content-Range": `bytes ${start}-${end}/${size}`,
          "Content-Length": String(end - start + 1),
        },
      });
    }
    return new Response(file, {
      headers: { ...baseHeaders, "Content-Length": String(size) },
    });
  }

  // Redirect a GitHub user-attachment (github.com/user-attachments/assets/<id>)
  // to a freshly signed URL the browser can fetch without GitHub cookies. PR
  // prose on the review surfaces embeds these (see the frontend markdown
  // renderer's gh-attachment rewrites); the canonical URL itself answers only
  // to cookie auth. `repo` names the registered repo whose PR the prose came
  // from — resolution is authorized through it. Same auth model as /media
  // above: unguessable ids, tailnet-only server. Media elements re-request on
  // seek/reload, so the redirect is uncacheable and each request gets a URL
  // that is valid now (the server caches resolutions inside the JWT window).
  const ghAsset = path.match(
    /^\/gh-asset\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$/i,
  );
  if (ghAsset && req.method === "GET") {
    let ghRepo: string | undefined;
    try {
      const repo = getRepo(url.searchParams.get("repo") || "");
      if (repo.host !== "codestorage") ghRepo = repo.ghRepo;
    } catch {
      // Unknown repo id — fall through to 404.
    }
    if (!ghRepo) return new Response("unknown repo", { status: 404 });
    const resolved = await resolveUserAttachment(ghAsset[1], ghRepo);
    if (!resolved) return new Response("not found", { status: 404 });
    return new Response(null, {
      status: 302,
      headers: { Location: resolved.url, "Cache-Control": "no-store" },
    });
  }

  return undefined;
}
