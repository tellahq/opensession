/**
 * Class strings for Docs (components/docs/). The page's prose itself is
 * `.markdown.markdown-doc` (styles/markdown-doc.css), the same document
 * scale a Markdown file opened on its own reads at; what only an editor
 * has (carets, placeholders, handles, selected nodes) is in
 * styles/blocks/docs-editor.css.
 */

/** The reading column every page and the home page share. */
export const DOCS_COLUMN = "mx-auto w-full max-w-page-narrow px-6 phone:px-4";

/** An image block's frame: centred, sized by its width attribute. */
export const DOCS_IMAGE = "group/image relative mx-auto max-w-full";

/** The grab bars on an image's sides, shown on hover. */
// ui-audit-keep: resize bars are a pointer affordance on top of the image; touch keeps the image's default width.
export const DOCS_IMAGE_HANDLE =
  "absolute top-1/2 h-12 w-1.5 -translate-y-1/2 cursor-ew-resize rounded-full bg-fg/60 opacity-0 transition-opacity group-hover/image:opacity-100";

/** The language and copy controls over a code block. */
// ui-audit-keep: the code's own chrome stays off the source until the block is hovered or focused, as in the chat's code blocks.
export const DOCS_CODE_BAR =
  "absolute top-1.5 right-1.5 left-1.5 z-1 flex items-center justify-between gap-1 opacity-0 transition-opacity group-hover/code:opacity-100 focus-within:opacity-100";

/** A Mermaid diagram drawn under its source. */
export const DOCS_DIAGRAM =
  "mt-2 mb-5 overflow-x-auto rounded-xl bg-panel px-4 py-4";

/** Markdown kept as written. */
export const DOCS_RAW_BLOCK = "my-3 rounded-xl bg-code-well px-4 py-3";

/** An inline link to another page. */
export const DOCS_PAGE_CHIP =
  "cursor-pointer rounded-sm font-medium text-fg underline decoration-line-strong underline-offset-[3px] hover:bg-hover hover:decoration-fg";

/** A floating toolbar over the text (selection, link, table). */
export const DOCS_TOOLBAR =
  "flex items-center gap-0.5 rounded-control bg-popup-glass p-1 [backdrop-filter:var(--popup-blur)] smooth-shadow-ring-md [--smooth-ring-color:var(--popup-ring)]";

/** A list popup that follows the caret (the `/` menu, the `[[` picker). */
export const DOCS_SUGGEST_POPUP =
  "fixed z-inline-float flex w-80 max-w-[calc(100vw-16px)] flex-col overflow-hidden rounded-popup bg-popup-glass [backdrop-filter:var(--popup-blur)] smooth-shadow-ring-md [--smooth-ring-color:var(--popup-ring)]";

/** One row of a suggestion popup. */
export function docsSuggestRow(active: boolean): string {
  return [
    "flex w-full min-h-10 items-center gap-3 rounded-control px-2 py-1.5 text-left phone:min-h-11",
    active ? "bg-hover" : "",
  ].join(" ");
}

/** The glyph tile at the start of a `/` menu row. */
export const DOCS_SUGGEST_TILE =
  "flex size-8 shrink-0 items-center justify-center rounded-md bg-panel text-label font-semibold text-dim";
