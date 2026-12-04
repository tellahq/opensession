/** Messages between the gateway (docs/client.ts) and docs-worker.ts. */

import type { DocsAuthor, DocsPagePin } from "../../shared/docs/types";

export const DOCS_METHODS = [
  "ensureSpace",
  "tree",
  "read",
  "search",
  "backlinks",
  "resolve",
  "locate",
  "history",
  "version",
  "activity",
  "trash",
  "writePage",
  "createAt",
  "restoreVersion",
  "createPage",
  "createFolder",
  "move",
  "moveFolder",
  "moveToSpace",
  "remove",
  "restoreFromTrash",
  "deleteForever",
  "saveAttachment",
  "readFile",
  "syncFromBare",
  "bareDir",
] as const;

export type DocsMethod = (typeof DOCS_METHODS)[number];

export type DocsWorkerRequest =
  | { t: "open"; base: string }
  | { t: "call"; id: number; method: DocsMethod | "presence"; args: unknown[] }
  | {
      t: "collab-open";
      connId: string;
      space: string;
      path: string;
      user: DocsAuthor;
      pin?: DocsPagePin;
    }
  | { t: "collab-msg"; connId: string; data: Uint8Array }
  | { t: "collab-close"; connId: string };

export type DocsWorkerResponse =
  | { t: "ok"; id: number; value: unknown }
  | { t: "error"; id: number; name: string; message: string; status?: number }
  | { t: "collab-send"; connId: string; data: Uint8Array }
  | { t: "collab-end"; connId: string; code: number; reason: string };
