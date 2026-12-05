/**
 * What the editor's node views need to know about the page they are on:
 * where it lives, how to open another page and where its files are. Provided
 * by DocEditor around the editor content, so node views (rendered in its
 * portals) read it like any other context.
 */

import { createContext, useContext } from "react";
import type { DocsTreeEntry } from "../../../shared/docs/types";
import { resolveLink } from "../../../shared/docs/paths";
import { isImagePath } from "../../../shared/docs/markdown";
import { docsFileUrl } from "../api/docs";

export interface DocPageContext {
  space: string;
  path: string;
  entries: DocsTreeEntry[];
  openPage: (space: string, path: string) => void;
  resolveWiki: (target: string) => Promise<string | null>;
  editMath: (pos: number) => void;
  editRaw: (pos: number, source: string) => void;
}

export const DocContext = createContext<DocPageContext | null>(null);

export function useDocContext(): DocPageContext {
  const value = useContext(DocContext);
  if (!value) throw new Error("DocContext is missing.");
  return value;
}

/** The URL an image or file in a page loads from. */
export function docAssetUrl(
  space: string,
  pagePath: string,
  src: string,
  wiki = false,
): string {
  if (/^(https?:|data:|blob:)/i.test(src)) return src;
  if (wiki) return docsFileUrl(space, src);
  const resolved = resolveLink(pagePath, src);
  return resolved ? docsFileUrl(space, resolved) : src;
}

/** Where an internal link goes: a page path in the space, or null. */
export function internalPageTarget(
  pagePath: string,
  href: string,
): string | null {
  const resolved = resolveLink(pagePath, href);
  if (!resolved) return null;
  if (/\.md$/i.test(resolved)) return resolved;
  return isImagePath(resolved) ? null : null;
}
