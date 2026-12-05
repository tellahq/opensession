/** Wire types of the Docs API (routes/docs.ts) and its worker. */

export interface DocsAuthor {
  name: string;
  email?: string;
}

export interface DocsSpaceInfo {
  id: string;
  /** "Team" or "Private". */
  label: string;
  kind: "team" | "personal";
}

export interface DocsTreeEntry {
  type: "page" | "folder";
  path: string;
  title: string;
  icon: string | null;
  updatedAt: number;
}

/** A page as it was written: its path in the commit `version`. Opening a
 *  page by its pin finds that page wherever it moved since, and never a
 *  later page that took its old path (DocsService.locate). */
export interface DocsPagePin {
  path: string;
  version: string;
}

export interface DocsPage {
  space: string;
  path: string;
  title: string;
  markdown: string;
  sha: string;
  updatedAt: number;
  /** The space's commit that holds this write (set by writes): with the
   *  path, a reference to this page that `locate` follows through later
   *  moves, and that a new page at the same path never matches. */
  version?: string;
}

export interface DocsSearchHit {
  space: string;
  path: string;
  title: string;
  icon: string | null;
  snippet: string | null;
  updatedAt: number;
}

export interface DocsHistoryEntry {
  sha: string;
  author: DocsAuthor;
  at: number;
  message: string;
}

export interface DocsActivity {
  space: string;
  path: string;
  title: string;
  icon: string | null;
  sha: string;
  author: DocsAuthor;
  at: number;
}

export interface DocsTrashEntry {
  path: string;
  title: string;
  deletedAt: number;
}

/**
 * Collaboration wire format, binary frames on /api/docs/collab. The first
 * byte is the message type; sync and awareness carry y-protocols payloads.
 */
export const COLLAB_SYNC = 0;
export const COLLAB_AWARENESS = 1;
/** Server -> client JSON: the page moved, was removed, or failed to open. */
export const COLLAB_CONTROL = 3;
/** The close code of a co-editing socket whose person may no longer use
 *  it: signed out, taken off the team, or sign-in turned on or off. The
 *  app's own socket closes with the same code. The browser never
 *  reconnects with the document it had. */
export const COLLAB_REVOKED = 4001;

export type CollabControl =
  /** The first frame on every socket, from the gateway: what let this
   *  connection in, as a value that says nothing else. It is the same for
   *  one sign-in session, and the same for every visitor while no sign-in
   *  is required. A browser reconnecting with a document it already has
   *  sends none of it unless this is what the document was let in as. */
  | { t: "admitted"; as: string }
  | { t: "hello"; epoch: string }
  | { t: "moved"; path: string }
  | { t: "removed" }
  | { t: "error"; message: string }
  | { t: "saved"; at: number };
