/**
 * Page model on the server: the shared schema, Markdown <-> ProseMirror JSON,
 * and the Yjs document the editors share. Runs on the docs worker only.
 */

import { getSchema } from "@tiptap/core";
import type { Node as PMNode, Schema } from "@tiptap/pm/model";
import {
  prosemirrorJSONToYXmlFragment,
  updateYFragment,
  yXmlFragmentToProsemirrorJSON,
} from "@tiptap/y-tiptap";
import * as Y from "yjs";
import {
  parseMarkdown,
  serializeMarkdown,
  type JSONNode,
} from "../../shared/docs/markdown";
import {
  DOCS_FRAGMENT,
  DOCS_META,
  docsSchemaExtensions,
} from "../../shared/docs/schema";

let cachedSchema: Schema | null = null;

export function docsSchema(): Schema {
  return (cachedSchema ??= getSchema(docsSchemaExtensions()));
}

function sortMarks(node: JSONNode): JSONNode {
  const out: JSONNode = { ...node };
  if (node.marks)
    out.marks = [...node.marks].sort((a, b) =>
      a.type < b.type ? -1 : a.type > b.type ? 1 : 0,
    );
  if (node.content) out.content = node.content.map(sortMarks);
  return out;
}

/** A key equal for two blocks with the same content and attributes. */
export function blockKey(node: JSONNode): string {
  try {
    const canonical = docsSchema().nodeFromJSON(node).toJSON() as JSONNode;
    return JSON.stringify(sortMarks(canonical));
  } catch {
    return JSON.stringify(sortMarks(node));
  }
}

/**
 * Validate each top-level block against the schema; a block the editor
 * cannot hold is kept as raw source instead of failing the whole page.
 */
function validBlocks(doc: JSONNode, sources: Map<JSONNode, string>): JSONNode {
  const schema = docsSchema();
  const content = (doc.content ?? []).map((block) => {
    try {
      schema.nodeFromJSON(block).check();
      return block;
    } catch {
      const raw = sources.get(block);
      return {
        type: "rawBlock",
        attrs: { source: raw ?? JSON.stringify(block) },
      };
    }
  });
  return { type: "doc", content };
}

/** The original source of unchanged top-level blocks, by content. */
export class PreservedBlocks {
  private readonly byKey = new Map<string, string[]>();
  add(node: JSONNode, raw: string) {
    const key = blockKey(node);
    const list = this.byKey.get(key);
    if (list) list.push(raw);
    else this.byKey.set(key, [raw]);
  }
  /** A lookup for one serialization: each source is used at most once. */
  lookup(): (node: JSONNode) => string | undefined {
    const used = new Map<string, number>();
    return (node) => {
      const key = blockKey(node);
      const list = this.byKey.get(key);
      if (!list) return undefined;
      const index = used.get(key) ?? 0;
      if (index >= list.length) return undefined;
      used.set(key, index + 1);
      return list[index];
    };
  }
}

export interface LoadedPage {
  frontmatter: string | null;
  doc: JSONNode;
  preserved: PreservedBlocks;
}

export function loadMarkdown(source: string): LoadedPage {
  const parsed = parseMarkdown(source);
  const sources = new Map<JSONNode, string>();
  const preserved = new PreservedBlocks();
  for (const block of parsed.blocks) {
    sources.set(block.node, block.raw);
    preserved.add(block.node, block.raw);
  }
  return {
    frontmatter: parsed.frontmatter,
    doc: validBlocks(parsed.doc, sources),
    preserved,
  };
}

export function toMarkdown(
  doc: JSONNode,
  frontmatter: string | null,
  preserved?: PreservedBlocks,
): string {
  return serializeMarkdown(doc, {
    frontmatter,
    preserve: preserved?.lookup(),
  });
}

/** Plain text of a document, for search. */
export function plainText(doc: JSONNode): string {
  const parts: string[] = [];
  const walk = (node: JSONNode) => {
    if (node.text) parts.push(node.text);
    if (node.type === "wikiLink")
      parts.push(String(node.attrs?.label ?? node.attrs?.target ?? ""));
    for (const child of node.content ?? []) walk(child);
    if (
      node.type !== "text" &&
      node.type !== "wikiLink" &&
      node.type !== "hardBreak"
    )
      parts.push("\n");
  };
  walk(doc);
  return parts
    .join("")
    .replace(/\n{2,}/g, "\n")
    .trim();
}

// ---------------------------------------------------------------------------
// Yjs

export function fragmentOf(ydoc: Y.Doc): Y.XmlFragment {
  return ydoc.getXmlFragment(DOCS_FRAGMENT);
}

export function metaOf(ydoc: Y.Doc): Y.Map<unknown> {
  return ydoc.getMap(DOCS_META);
}

/** Fill an empty Y.Doc with a page. */
export function seedYDoc(ydoc: Y.Doc, page: LoadedPage, origin?: unknown) {
  ydoc.transact(() => {
    prosemirrorJSONToYXmlFragment(docsSchema(), page.doc, fragmentOf(ydoc));
    metaOf(ydoc).set("frontmatter", page.frontmatter);
  }, origin);
}

export function yDocJSON(ydoc: Y.Doc): JSONNode {
  return yXmlFragmentToProsemirrorJSON(fragmentOf(ydoc)) as JSONNode;
}

export function yDocFrontmatter(ydoc: Y.Doc): string | null {
  const value = metaOf(ydoc).get("frontmatter");
  return typeof value === "string" ? value : null;
}

/**
 * Bring a live document to new content (a file changed under it), touching
 * only what differs, so people editing keep their place.
 */
export function applyDocToYDoc(
  ydoc: Y.Doc,
  page: Pick<LoadedPage, "doc" | "frontmatter">,
  origin?: unknown,
) {
  const node: PMNode = docsSchema().nodeFromJSON(page.doc);
  ydoc.transact(() => {
    updateYFragment(ydoc, fragmentOf(ydoc), node, {
      mapping: new Map(),
      isOMark: new Map(),
    });
    if (yDocFrontmatter(ydoc) !== page.frontmatter)
      metaOf(ydoc).set("frontmatter", page.frontmatter);
  }, origin);
}
