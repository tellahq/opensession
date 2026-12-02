/**
 * Roadmap routes: Library → Roadmap's HTTP surface over the store in
 * src/server/roadmap.ts. One roadmap for the instance; every signed-in
 * person can read and edit it, the way they can every Library page.
 */

import type { RouteContext } from "./context";
import { requestUser } from "./context";
import {
  createInitiative,
  createProduct,
  deleteProduct,
  updateProduct,
  deleteIdea,
  deleteInitiative,
  getRoadmap,
  linkWork,
  postInitiativeUpdate,
  setDirection,
  suggestIdea,
  unlinkWork,
  updateIdea,
  updateInitiative,
} from "../roadmap";

const ID = "[A-Za-z0-9-]+";
const INITIATIVE = new RegExp(`^/api/roadmap/initiatives/(ini-${ID})$`);
const INITIATIVE_UPDATES = new RegExp(
  `^/api/roadmap/initiatives/(ini-${ID})/updates$`,
);
const INITIATIVE_LINKS = new RegExp(
  `^/api/roadmap/initiatives/(ini-${ID})/links$`,
);
const INITIATIVE_LINK = new RegExp(
  `^/api/roadmap/initiatives/(ini-${ID})/links/(lnk-${ID})$`,
);
const IDEA = new RegExp(`^/api/roadmap/ideas/(idea-${ID})$`);
const PRODUCT = new RegExp(`^/api/roadmap/products/(${ID})$`);

function bad(error: unknown, status = 400): Response {
  const message = error instanceof Error ? error.message : String(error);
  return Response.json(
    { error: message },
    { status: message.startsWith("unknown ") ? 404 : status },
  );
}

async function body(req: Request): Promise<Record<string, unknown> | null> {
  const parsed = await req.json().catch(() => null);
  return parsed && typeof parsed === "object" && !Array.isArray(parsed)
    ? (parsed as Record<string, unknown>)
    : null;
}

export async function handleRoadmapRoutes(
  ctx: RouteContext,
): Promise<Response | undefined> {
  const { req, path } = ctx;
  if (!path.startsWith("/api/roadmap")) return undefined;

  if (path === "/api/roadmap" && req.method === "GET")
    return Response.json(await getRoadmap());

  if (req.method === "GET") return undefined;
  const json = await body(req);
  if (!json && req.method !== "DELETE")
    return Response.json({ error: "expected a JSON object" }, { status: 400 });
  const input = json ?? {};
  const by = requestUser(ctx, input.user) || undefined;

  try {
    if (path === "/api/roadmap/direction" && req.method === "PUT") {
      if (typeof input.text !== "string")
        return Response.json(
          { error: "expected { text: string }" },
          { status: 400 },
        );
      return Response.json({
        direction: await setDirection(
          input.text,
          by,
          typeof input.product === "string" ? input.product : undefined,
        ),
      });
    }

    if (path === "/api/roadmap/products" && req.method === "POST")
      return Response.json({ product: await createProduct(input, by) });

    const product = path.match(PRODUCT);
    if (product && req.method === "PATCH")
      return Response.json({
        product: await updateProduct(product[1]!, input, by),
      });
    if (product && req.method === "DELETE") {
      await deleteProduct(product[1]!, by);
      return Response.json({ ok: true });
    }

    if (path === "/api/roadmap/initiatives" && req.method === "POST")
      return Response.json({ initiative: await createInitiative(input, by) });

    let match = path.match(INITIATIVE);
    if (match && req.method === "PATCH")
      return Response.json({
        initiative: await updateInitiative(match[1]!, input, by),
      });
    if (match && req.method === "DELETE") {
      await deleteInitiative(match[1]!, by);
      return Response.json({ ok: true });
    }

    match = path.match(INITIATIVE_UPDATES);
    if (match && req.method === "POST")
      return Response.json({
        update: await postInitiativeUpdate(match[1]!, input, by),
      });

    match = path.match(INITIATIVE_LINKS);
    if (match && req.method === "POST")
      return Response.json({
        link: await linkWork(
          match[1]!,
          { sessionId: input.sessionId, url: input.url, title: input.title },
          by,
        ),
      });

    match = path.match(INITIATIVE_LINK);
    if (match && req.method === "DELETE") {
      await unlinkWork(match[1]!, match[2]!);
      return Response.json({ ok: true });
    }

    if (path === "/api/roadmap/ideas" && req.method === "POST") {
      const signal =
        typeof input.signal === "object" && input.signal
          ? (input.signal as Record<string, unknown>)
          : undefined;
      const result = await suggestIdea(
        {
          title: input.title,
          problem: input.problem,
          product: input.product,
          ideaId: input.ideaId,
          initiativeId: input.initiativeId,
          signal: signal && { ...signal, source: signal.source ?? "team" },
        },
        by,
      );
      return Response.json(result);
    }

    match = path.match(IDEA);
    if (match && req.method === "PATCH")
      return Response.json({ idea: await updateIdea(match[1]!, input, by) });
    if (match && req.method === "DELETE") {
      await deleteIdea(match[1]!, by);
      return Response.json({ ok: true });
    }
  } catch (e) {
    return bad(e);
  }
  return undefined;
}
