/**
 * The page tree of a Docs space, built from the flat list the server sends.
 * A page `A.md` holds what is in the folder `A/`; a folder without a page of
 * its own is a plain folder. Folders come first, then pages, by title.
 */

import type { DocsTreeEntry } from "../../shared/docs/types";
import { dirname, pageFolder } from "../../shared/docs/paths";

export interface DocsTreeNode {
  entry: DocsTreeEntry;
  /** The folder its children live in. */
  folder: string;
  children: DocsTreeNode[];
}

export function buildDocsTree(entries: DocsTreeEntry[]): DocsTreeNode[] {
  const byFolder = new Map<string, DocsTreeNode[]>();
  const nodes = entries.map((entry): DocsTreeNode => ({
    entry,
    folder: entry.type === "page" ? pageFolder(entry.path) : entry.path,
    children: [],
  }));
  for (const node of nodes) {
    const parent = dirname(node.entry.path);
    const list = byFolder.get(parent);
    if (list) list.push(node);
    else byFolder.set(parent, [node]);
  }
  const sort = (list: DocsTreeNode[]) =>
    list.sort((a, b) => {
      if (a.entry.type !== b.entry.type)
        return a.entry.type === "folder" ? -1 : 1;
      return a.entry.title.localeCompare(b.entry.title, undefined, {
        numeric: true,
        sensitivity: "base",
      });
    });
  for (const node of nodes)
    node.children = sort(byFolder.get(node.folder) ?? []);
  // Pages whose folder holds a page of a parent that does not exist still
  // need a home: anything whose parent folder is not a node lands at root.
  const folders = new Set(nodes.map((node) => node.folder));
  const roots = nodes.filter((node) => {
    const parent = dirname(node.entry.path);
    return parent === "" || !folders.has(parent);
  });
  return sort(roots);
}

/** Folders on the way to `path` (to open them when the page is opened). */
export function ancestorFolders(path: string): string[] {
  const out: string[] = [];
  for (let dir = dirname(path); dir; dir = dirname(dir)) out.push(dir);
  return out;
}

/** The breadcrumb of a page: its ancestors' entries, outermost first. */
export function docsBreadcrumb(
  entries: DocsTreeEntry[],
  path: string,
): DocsTreeEntry[] {
  const byFolder = new Map<string, DocsTreeEntry>();
  for (const entry of entries)
    byFolder.set(
      entry.type === "page" ? pageFolder(entry.path) : entry.path,
      entry,
    );
  return ancestorFolders(path)
    .reverse()
    .map((folder) => byFolder.get(folder))
    .filter((entry): entry is DocsTreeEntry => !!entry);
}

/** Children of a page, for the list under it. */
export function childEntries(
  entries: DocsTreeEntry[],
  path: string,
): DocsTreeEntry[] {
  const folder = pageFolder(path);
  return entries
    .filter((entry) => dirname(entry.path) === folder)
    .sort((a, b) =>
      a.title.localeCompare(b.title, undefined, { numeric: true }),
    );
}
