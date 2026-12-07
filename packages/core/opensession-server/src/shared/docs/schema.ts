/**
 * The document model of a Docs page, shared by the editor (frontend) and the
 * docs worker (server). Both sides build the same ProseMirror schema from
 * this list, so a page converted to Yjs on the server opens unchanged in the
 * editor, and what the editor writes converts back to the same Markdown.
 *
 * Only schema lives here: node views, menus and collaboration are added by
 * the editor on top (frontend/components/docs/editor-extensions.ts), and the
 * server never imports React.
 */

import { Node, mergeAttributes, type AnyExtension } from "@tiptap/core";
import StarterKit, { type StarterKitOptions } from "@tiptap/starter-kit";
import Code from "@tiptap/extension-code";
import CodeBlock from "@tiptap/extension-code-block";
import Image from "@tiptap/extension-image";
import { TaskItem, TaskList } from "@tiptap/extension-list";
import { TableKit } from "@tiptap/extension-table";
import {
  Details,
  DetailsContent,
  DetailsSummary,
} from "@tiptap/extension-details";
import { BlockMath, InlineMath } from "@tiptap/extension-mathematics";

/** GitHub / Obsidian alert kinds a callout can be. */
export const CALLOUT_KINDS = [
  "note",
  "tip",
  "important",
  "warning",
  "caution",
] as const;
export type CalloutKind = (typeof CALLOUT_KINDS)[number];

/**
 * `> [!NOTE] Title` in Markdown. Obsidian accepts any word as the kind, so
 * the attribute keeps whatever was written; the editor styles the five
 * GitHub kinds and treats anything else as a note.
 */
export const Callout = Node.create({
  name: "callout",
  group: "block",
  content: "block+",
  defining: true,
  addAttributes() {
    return {
      kind: { default: "note" },
      title: { default: null },
      /** Obsidian's foldable marker: "+" or "-" after the kind. */
      fold: { default: null },
    };
  },
  parseHTML() {
    return [
      {
        tag: "div[data-callout]",
        getAttrs: (el) => ({
          kind: (el as HTMLElement).getAttribute("data-callout") || "note",
        }),
      },
    ];
  },
  renderHTML({ node, HTMLAttributes }) {
    return [
      "div",
      mergeAttributes(HTMLAttributes, { "data-callout": node.attrs.kind }),
      0,
    ];
  },
});

/**
 * Markdown the editor has no block for (raw HTML, link reference
 * definitions, anything a parser does not map). Kept byte for byte and shown
 * as source, so opening and saving a page never loses what a person or an
 * agent wrote.
 */
export const RawBlock = Node.create({
  name: "rawBlock",
  group: "block",
  atom: true,
  selectable: true,
  draggable: true,
  addAttributes() {
    return { source: { default: "" } };
  },
  parseHTML() {
    return [{ tag: "pre[data-raw-block]" }];
  },
  renderHTML({ node }) {
    return ["pre", { "data-raw-block": "" }, node.attrs.source];
  },
});

/** Inline HTML the editor has no mark for, kept as written. */
export const RawInline = Node.create({
  name: "rawInline",
  group: "inline",
  inline: true,
  atom: true,
  addAttributes() {
    return { source: { default: "" } };
  },
  parseHTML() {
    return [{ tag: "code[data-raw-inline]" }];
  },
  renderHTML({ node }) {
    return ["code", { "data-raw-inline": "" }, node.attrs.source];
  },
});

/**
 * An Obsidian wiki link, `[[Target#heading|Label]]`. The target is a page
 * name resolved like Obsidian does (shortest unique path), so it survives in
 * the file exactly as typed.
 */
export const WikiLink = Node.create({
  name: "wikiLink",
  group: "inline",
  inline: true,
  atom: true,
  selectable: true,
  addAttributes() {
    return {
      target: { default: "" },
      label: { default: null },
    };
  },
  parseHTML() {
    return [{ tag: "a[data-wiki-link]" }];
  },
  renderHTML({ node }) {
    return [
      "a",
      { "data-wiki-link": node.attrs.target },
      node.attrs.label || node.attrs.target,
    ];
  },
});

/** Images are blocks; `wiki` marks Obsidian's `![[file.png]]` embed form. */
export const DocImage = Image.extend({
  addAttributes() {
    return {
      ...this.parent?.(),
      wiki: { default: false, rendered: false },
    };
  },
}).configure({ inline: false, allowBase64: false });

/** Inline code that can sit inside a link or bold text, as Markdown allows. */
export const DocCode = Code.extend({ excludes: "" });

/** Fenced code; `language` is the fence's info string (mermaid is a diagram). */
export const DocCodeBlock = CodeBlock.configure({
  defaultLanguage: null,
  enableTabIndentation: true,
});

/** StarterKit's part of the page model. The editor adds its classes on
 *  top (lib/docs-editor/editor-styles.ts) and keeps the rest. */
export const DOCS_STARTER_OPTIONS = {
  // Collaboration brings its own history.
  undoRedo: false,
  code: false,
  codeBlock: false,
  link: { openOnClick: false, autolink: true, linkOnPaste: true },
  heading: { levels: [1, 2, 3, 4, 5, 6] },
  trailingNode: false,
  dropcursor: false,
  gapcursor: false,
  listKeymap: false,
} satisfies Partial<StarterKitOptions>;

/**
 * The page model, in a fixed order (order affects mark precedence). The
 * editor passes `overrides` to swap in the same nodes with node views and
 * options; anything it replaces must keep the node's name and attributes.
 */
export function docsSchemaExtensions(
  overrides: Record<string, AnyExtension> = {},
): AnyExtension[] {
  const list: AnyExtension[] = [
    StarterKit.configure(DOCS_STARTER_OPTIONS),
    DocCode,
    DocCodeBlock,
    TaskList,
    TaskItem.configure({ nested: true }),
    TableKit.configure({ table: { resizable: false } }),
    Details.configure({ persist: true }),
    DetailsSummary,
    DetailsContent,
    InlineMath,
    BlockMath,
    Callout,
    RawBlock,
    RawInline,
    WikiLink,
    DocImage,
  ];
  return list.map((extension) => overrides[extension.name] ?? extension);
}

/** The Yjs XML fragment the editor binds to. */
export const DOCS_FRAGMENT = "default";
/** The Yjs map holding page metadata (raw frontmatter). */
export const DOCS_META = "meta";
