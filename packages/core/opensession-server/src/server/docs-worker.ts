/**
 * Bun Worker that owns Docs: the git repositories and checkouts of every
 * space (docs/service.ts) and the live co-editing rooms (docs/collab.ts).
 * The gateway thread never touches a page file or runs git for Docs; it
 * forwards HTTP calls and collaboration frames through docs/client.ts.
 */
import { join } from "node:path";
import { DocsCollab } from "./docs/collab";
import {
  DOCS_METHODS,
  type DocsWorkerRequest,
  type DocsWorkerResponse,
} from "./docs/protocol";
import { DocsService } from "./docs/service";

declare const self: Worker;

let service: DocsService | undefined;
let collab: DocsCollab | undefined;

function post(message: DocsWorkerResponse, transfer?: Transferable[]) {
  self.postMessage(message, transfer ?? []);
}

function open(base: string) {
  service = new DocsService({ base });
  collab = new DocsCollab(
    service,
    {
      send: (connId, data) => post({ t: "collab-send", connId, data }),
      close: (connId, code, reason) =>
        post({ t: "collab-end", connId, code, reason }),
    },
    join(base, "ystate"),
  );
}

const allowed = new Set<string>(DOCS_METHODS);

self.onmessage = async (event: MessageEvent<DocsWorkerRequest>) => {
  const request = event.data;
  if (request.t === "open") {
    if (!service || service.opts.base !== request.base) open(request.base);
    return;
  }
  if (!service || !collab) open(join(process.cwd(), ".opensession-docs"));
  const docs = service!;
  const rooms = collab!;
  switch (request.t) {
    case "collab-open":
      void rooms.open(
        request.connId,
        request.space,
        request.path,
        request.user,
        request.pin,
      );
      return;
    case "collab-msg":
      rooms.message(request.connId, request.data);
      return;
    case "collab-close":
      rooms.close(request.connId);
      return;
    case "call":
      break;
  }
  try {
    let value: unknown;
    if (request.method === "presence")
      value = rooms.presence(String(request.args[0]));
    else {
      if (!allowed.has(request.method))
        throw new Error(`Unknown method ${request.method}`);
      const fn = (
        docs as unknown as Record<string, (...a: unknown[]) => unknown>
      )[request.method];
      value = await fn.apply(docs, request.args);
    }
    post({ t: "ok", id: request.id, value });
  } catch (error) {
    const e = error as Error & { status?: number };
    post({
      t: "error",
      id: request.id,
      name: e?.name ?? "Error",
      message: e?.message ?? String(error),
      status: e?.status,
    });
  }
};
