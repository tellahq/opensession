/**
 * /api/docs: pages, folders, files, search, history and trash of the Docs
 * spaces a person can see (the team's and their own). All work runs on the
 * docs worker (docs/client.ts); this module only checks access and shapes
 * requests. Live co-editing is a WebSocket on /api/docs/collab
 * (docs/collab-ws.ts).
 */

import type { RouteContext } from "./context";
import { docs, DocsRequestError } from "../docs/client";
import { imageContentType, imageHeaders } from "../image-mime";
import { webAuthRequired } from "../web-auth";
import {
  DocsPathError,
  TEAM_SPACE,
  personalSpace,
} from "../../shared/docs/paths";
import type {
  DocsActivity,
  DocsAuthor,
  DocsSpaceInfo,
} from "../../shared/docs/types";

const MAX_UPLOAD_BYTES = 25 * 1024 * 1024;

export interface DocsViewer {
  author: DocsAuthor;
  personal: string;
  spaces: string[];
}

/**
 * Who is asking, and which spaces they can open; null when signed out, or
 * when the caller is the machine identity local tooling signs in with: it
 * has a login but is nobody on the team, so it gets no space. Agents reach
 * Team pages through the Docs tools instead.
 */
export function docsViewer(
  ctx: Pick<RouteContext, "authUser">,
): DocsViewer | null {
  if (ctx.authUser?.automation) return null;
  const login = ctx.authUser?.login?.trim();
  if (!login && webAuthRequired()) return null;
  const personal = personalSpace(login || "local");
  return {
    author: {
      name: ctx.authUser?.name || login || "You",
      email: login ? `${login}@users.noreply.github.com` : undefined,
    },
    personal,
    spaces: [TEAM_SPACE, personal],
  };
}

function spaceInfo(viewer: DocsViewer): DocsSpaceInfo[] {
  return [
    { id: TEAM_SPACE, label: "Team", kind: "team" },
    { id: viewer.personal, label: "Private", kind: "personal" },
  ];
}

function fail(error: unknown): Response {
  if (error instanceof DocsRequestError)
    return Response.json({ error: error.message }, { status: error.status });
  if (error instanceof DocsPathError)
    return Response.json({ error: error.message }, { status: 400 });
  console.warn("[docs] request failed:", error);
  return Response.json({ error: "Docs request failed." }, { status: 500 });
}

async function body(req: Request): Promise<Record<string, unknown>> {
  try {
    const value = await req.json();
    return value && typeof value === "object"
      ? (value as Record<string, unknown>)
      : {};
  } catch {
    return {};
  }
}

function str(value: unknown): string | undefined {
  return typeof value === "string" && value.length ? value : undefined;
}

const NOT_KEPT = "no-store";

/**
 * Nothing Docs serves may be kept by the browser: a page, a search result
 * or an attachment is only for whoever is signed in when it is asked for.
 * A copy the browser reuses never reaches the space check, so the next
 * person to sign in on that browser could open a Private attachment's
 * link from its history. `private` only keeps shared caches out.
 */
export async function handleDocsRoutes(
  ctx: RouteContext,
): Promise<Response | undefined> {
  const response = await route(ctx);
  response?.headers.set("Cache-Control", NOT_KEPT);
  return response;
}

async function route(ctx: RouteContext): Promise<Response | undefined> {
  const { req, path, url } = ctx;
  if (!path.startsWith("/api/docs/") || path === "/api/docs/collab")
    return undefined;
  const viewer = docsViewer(ctx);
  if (!viewer)
    return Response.json({ error: "Sign in to use Docs." }, { status: 401 });
  const route = path.slice("/api/docs/".length);
  const method = req.method;

  const spaceParam = (value: unknown): string | Response => {
    const space = str(value) ?? TEAM_SPACE;
    if (!viewer.spaces.includes(space))
      return Response.json({ error: "Space not found." }, { status: 404 });
    return space;
  };

  try {
    if (route === "spaces" && method === "GET") {
      await Promise.all(
        viewer.spaces.map((space) => docs.call("ensureSpace", space)),
      );
      return Response.json({ spaces: spaceInfo(viewer) });
    }

    if (route === "search" && method === "GET") {
      const only = url.searchParams.get("space");
      const spaces = only
        ? viewer.spaces.filter((s) => s === only)
        : viewer.spaces;
      const limit = Math.min(100, Number(url.searchParams.get("limit")) || 30);
      const hits = await docs.call(
        "search",
        spaces,
        url.searchParams.get("q") ?? "",
        limit,
      );
      return Response.json({ hits });
    }

    if (route === "activity" && method === "GET") {
      const lists = await Promise.all(
        viewer.spaces.map((space) => docs.call("activity", space, 40)),
      );
      const merged: DocsActivity[] = lists
        .flat()
        .sort((a, b) => b.at - a.at)
        .slice(0, 40);
      return Response.json({ activity: merged });
    }

    // Everything below names one space.
    const query = url.searchParams;
    const json =
      method === "GET" || method === "DELETE"
        ? {}
        : route === "upload"
          ? {}
          : await body(req);
    const space = spaceParam(query.get("space") ?? json.space);
    if (space instanceof Response) return space;

    switch (`${method} ${route}`) {
      case "GET tree":
        return Response.json({ entries: await docs.call("tree", space) });
      case "GET presence":
        return Response.json({ presence: await docs.presence(space) });
      case "GET page": {
        const page = await docs.call("read", space, query.get("path") ?? "");
        return Response.json({ page });
      }
      case "POST pages": {
        const page = await docs.call(
          "createPage",
          space,
          {
            parent: str(json.parent) ?? null,
            folder: str(json.folder) ?? null,
            title: str(json.title),
            markdown:
              typeof json.markdown === "string" ? json.markdown : undefined,
          },
          viewer.author,
        );
        return Response.json({ page });
      }
      case "POST folders": {
        const folder = str(json.path);
        if (!folder)
          return Response.json({ error: "path is required." }, { status: 400 });
        return Response.json({
          path: await docs.call("createFolder", space, folder, viewer.author),
        });
      }
      case "POST move": {
        const from = str(json.from);
        const to = str(json.to);
        const toSpace = str(json.toSpace);
        if (!from)
          return Response.json({ error: "from is required." }, { status: 400 });
        if (toSpace && toSpace !== space) {
          if (!viewer.spaces.includes(toSpace))
            return Response.json(
              { error: "Space not found." },
              { status: 404 },
            );
          const moved = await docs.call(
            "moveToSpace",
            space,
            from,
            toSpace,
            str(json.toFolder) ?? null,
            viewer.author,
          );
          return Response.json({ space: toSpace, path: moved });
        }
        if (!to)
          return Response.json({ error: "to is required." }, { status: 400 });
        const moved = from.endsWith(".md")
          ? await docs.call("move", space, from, to, viewer.author)
          : await docs.call("moveFolder", space, from, to, viewer.author);
        return Response.json({ space, path: moved });
      }
      case "DELETE page": {
        await docs.call(
          "remove",
          space,
          query.get("path") ?? "",
          viewer.author,
        );
        return Response.json({ ok: true });
      }
      case "GET trash":
        return Response.json({ entries: await docs.call("trash", space) });
      case "POST trash/restore": {
        const restored = await docs.call(
          "restoreFromTrash",
          space,
          str(json.path) ?? "",
          viewer.author,
        );
        return Response.json({ path: restored });
      }
      case "DELETE trash": {
        await docs.call(
          "deleteForever",
          space,
          query.get("path") ?? "",
          viewer.author,
        );
        return Response.json({ ok: true });
      }
      case "GET backlinks":
        return Response.json({
          hits: await docs.call("backlinks", space, query.get("path") ?? ""),
        });
      case "GET resolve": {
        const resolved = await docs.call(
          "resolve",
          space,
          query.get("target") ?? "",
          query.get("from") ?? undefined,
        );
        return Response.json({ path: resolved });
      }
      case "GET locate":
        return Response.json({
          path: await docs.call(
            "locate",
            space,
            query.get("path") ?? "",
            query.get("version") ?? "",
          ),
        });
      case "GET history":
        return Response.json({
          entries: await docs.call("history", space, query.get("path") ?? ""),
        });
      case "GET version": {
        const markdown = await docs.call(
          "version",
          space,
          query.get("path") ?? "",
          query.get("sha") ?? "",
        );
        return Response.json({ markdown });
      }
      case "POST restore-version": {
        const pagePath = str(json.path);
        const sha = str(json.sha);
        // `at`: a commit that held the page as the dialog showed it. It
        // says which page is meant; `sha` only picks the text.
        const at = str(json.at);
        if (!pagePath || !sha || !at)
          return Response.json(
            { error: "path, sha and at are required." },
            { status: 400 },
          );
        const page = await docs.call(
          "restoreVersion",
          space,
          pagePath,
          sha,
          at,
          viewer.author,
        );
        return Response.json({ page });
      }
      case "POST upload": {
        const page = query.get("page");
        const name = query.get("name") || "file";
        if (!page)
          return Response.json({ error: "page is required." }, { status: 400 });
        const length = Number(req.headers.get("content-length") || 0);
        if (length > MAX_UPLOAD_BYTES)
          return Response.json(
            { error: "Files can be up to 25 MB." },
            { status: 413 },
          );
        const bytes = new Uint8Array(await req.arrayBuffer());
        if (bytes.byteLength > MAX_UPLOAD_BYTES)
          return Response.json(
            { error: "Files can be up to 25 MB." },
            { status: 413 },
          );
        const saved = await docs.call(
          "saveAttachment",
          space,
          page,
          name,
          bytes,
          viewer.author,
        );
        return Response.json(saved);
      }
      case "GET file": {
        const file = await docs.call(
          "readFile",
          space,
          query.get("path") ?? "",
        );
        if (!file)
          return Response.json({ error: "File not found." }, { status: 404 });
        const type = imageContentType(file.path);
        const headers = type
          ? imageHeaders(type, NOT_KEPT)
          : {
              "Content-Type": "application/octet-stream",
              "Content-Disposition": `attachment; filename="${encodeURIComponent(file.path.split("/").pop() ?? "file")}"`,
              "X-Content-Type-Options": "nosniff",
              "Cache-Control": NOT_KEPT,
            };
        return new Response(file.bytes as unknown as BodyInit, { headers });
      }
    }
    return Response.json({ error: "Not found" }, { status: 404 });
  } catch (error) {
    return fail(error);
  }
}
