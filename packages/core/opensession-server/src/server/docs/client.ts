/**
 * Gateway-side facade for Docs. Every file and git operation, and every
 * co-editing room, lives on docs-worker.ts; this module posts requests and
 * relays collaboration frames between browser sockets and the worker.
 * Nothing starts at import: the worker starts on the first call.
 */

import { workerEntry } from "../../runner-host/exe";
import { stateDir } from "../paths";
import type { DocsAuthor, DocsPagePin } from "../../shared/docs/types";
import type { DocsService } from "./service";
import type {
  DocsMethod,
  DocsWorkerRequest,
  DocsWorkerResponse,
} from "./protocol";

const REQUEST_TIMEOUT_MS = 120_000;

type AnyFn = (...args: never[]) => unknown;
type Args<M extends keyof DocsService> = DocsService[M] extends AnyFn
  ? Parameters<DocsService[M]>
  : never;
type Result<M extends keyof DocsService> = DocsService[M] extends AnyFn
  ? Awaited<ReturnType<DocsService[M]>>
  : never;

export class DocsRequestError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
    this.name = "DocsRequestError";
  }
}

export function docsDir(): string {
  return process.env.OPENSESSION_DOCS_DIR || stateDir("docs");
}

interface CollabSocket {
  send(data: Uint8Array): unknown;
  close(code?: number, reason?: string): unknown;
}

type WorkerHandle = Worker & { ref(): void; unref(): void };

class DocsWorkerClient {
  private worker: WorkerHandle | null = null;
  private nextId = 1;
  private readonly pending = new Map<
    number,
    {
      resolve: (value: unknown) => void;
      reject: (error: Error) => void;
      timer: ReturnType<typeof setTimeout>;
    }
  >();
  readonly sockets = new Map<string, CollabSocket>();

  constructor(readonly base: string) {}

  private ensure(): WorkerHandle {
    if (this.worker) return this.worker;
    const url = workerEntry(
      "docs-worker.js",
      new URL("../docs-worker.ts", import.meta.url).href,
    );
    const worker = new Worker(url, { type: "module" }) as WorkerHandle;
    worker.addEventListener("message", (event: MessageEvent) => {
      if (this.worker !== worker) return;
      this.receive(event.data as DocsWorkerResponse);
    });
    worker.addEventListener("error", (event) => {
      if (this.worker !== worker) return;
      this.fail(
        new DocsRequestError(`Docs worker failed: ${event.message}`, 503),
      );
    });
    worker.unref();
    worker.postMessage({
      t: "open",
      base: this.base,
    } satisfies DocsWorkerRequest);
    this.worker = worker;
    return worker;
  }

  private post(message: DocsWorkerRequest) {
    this.ensure().postMessage(message);
  }

  private refresh() {
    if (!this.worker) return;
    if (this.pending.size || this.sockets.size) this.worker.ref();
    else this.worker.unref();
  }

  call(method: DocsMethod | "presence", args: unknown[]): Promise<unknown> {
    const id = this.nextId++;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pending.delete(id);
        reject(new DocsRequestError("Docs request timed out.", 503));
        this.refresh();
      }, REQUEST_TIMEOUT_MS);
      timer.unref?.();
      this.pending.set(id, { resolve, reject, timer });
      this.post({ t: "call", id, method, args });
      this.refresh();
    });
  }

  private receive(message: DocsWorkerResponse) {
    if (message.t === "collab-send") {
      const socket = this.sockets.get(message.connId);
      try {
        socket?.send(message.data);
      } catch {}
      return;
    }
    if (message.t === "collab-end") {
      const socket = this.sockets.get(message.connId);
      this.sockets.delete(message.connId);
      try {
        socket?.close(message.code, message.reason);
      } catch {}
      this.refresh();
      return;
    }
    const pending = this.pending.get(message.id);
    if (!pending) return;
    this.pending.delete(message.id);
    clearTimeout(pending.timer);
    if (message.t === "ok") pending.resolve(message.value);
    else
      pending.reject(
        new DocsRequestError(message.message, message.status ?? 500),
      );
    this.refresh();
  }

  private fail(error: Error) {
    const worker = this.worker;
    this.worker = null;
    worker?.terminate();
    for (const pending of this.pending.values()) {
      clearTimeout(pending.timer);
      pending.reject(error);
    }
    this.pending.clear();
    for (const socket of this.sockets.values()) {
      try {
        socket.close(1011, "Docs restarted");
      } catch {}
    }
    this.sockets.clear();
  }

  collabOpen(
    connId: string,
    socket: CollabSocket,
    space: string,
    path: string,
    user: DocsAuthor,
    pin?: DocsPagePin,
  ) {
    this.sockets.set(connId, socket);
    this.post({ t: "collab-open", connId, space, path, user, pin });
    this.refresh();
  }

  collabMessage(connId: string, data: Uint8Array) {
    if (!this.sockets.has(connId)) return;
    this.post({ t: "collab-msg", connId, data });
  }

  collabClose(connId: string) {
    if (!this.sockets.delete(connId)) return;
    this.post({ t: "collab-close", connId });
    this.refresh();
  }
}

const g = globalThis as typeof globalThis & { __osDocs?: DocsWorkerClient };

function client(): DocsWorkerClient {
  const base = docsDir();
  if (g.__osDocs && g.__osDocs.base !== base) g.__osDocs = undefined;
  return (g.__osDocs ??= new DocsWorkerClient(base));
}

export const docs = {
  call<M extends DocsMethod & keyof DocsService>(
    method: M,
    ...args: Args<M>
  ): Promise<Result<M>> {
    return client().call(method, args) as Promise<Result<M>>;
  },
  presence(space: string): Promise<Record<string, DocsAuthor[]>> {
    return client().call("presence", [space]) as Promise<
      Record<string, DocsAuthor[]>
    >;
  },
  collabOpen(
    connId: string,
    socket: CollabSocket,
    space: string,
    path: string,
    user: DocsAuthor,
    pin?: DocsPagePin,
  ) {
    client().collabOpen(connId, socket, space, path, user, pin);
  },
  collabMessage(connId: string, data: Uint8Array) {
    client().collabMessage(connId, data);
  },
  collabClose(connId: string) {
    client().collabClose(connId);
  },
};
