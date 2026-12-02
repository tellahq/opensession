/**
 * A large ```json fence rendered as a collapsible tree, with a toggle back to
 * the raw highlighted text. Small JSON (under the thresholds below) stays
 * shiki-highlighted code, and JSON that does not parse (still streaming,
 * comments, trailing commas) declines too.
 *
 * The block keeps the copy and wrap controls: the fence's own <pre> stays
 * inside it, hidden while the tree shows, so the copy control (which reads
 * the first <pre> in the wrapper) still copies the JSON text rather than
 * the tree's labels. Switching to Raw reveals that <pre>, highlighted on
 * first use.
 *
 * The fence is parsed once into a tagged tree (`JsonNode`), and the rows are
 * built from it as an HTML string by pure functions (json-tree-block.test.ts);
 * the DOM part is the swap, a delegated click handler and lazy rendering of
 * a folded node's children on first expand.
 */

import * as stylex from "@stylexjs/stylex";
import { z } from "zod";
import { chevronRightIconMarkup } from "../components/icons";
import { buttonMarkup } from "../ui/markup";
import { classString } from "../ui/sx";
import {
  color,
  corner,
  focus,
  font,
  media,
  motion,
  radius,
  space,
  stroke,
  text,
  weight,
} from "../ui/tokens.stylex";
import { jsonInk, richBlock } from "./blocks.stylex";
import { codeStyles, MD } from "./markdown-classes";
import type { FenceUpgrader } from "./fence-upgraders";

/**
 * A condition that holds wherever the block renders (inside a message), at
 * (0,2,0): it outranks base-markdown.css's `.markdown <el>` rules and ties
 * `.markdown .md-code-well` for the block's own elements, as the old
 * `.markdown .md-…` selectors did. Each use repeats a default value; it falls
 * away once those prose rules move onto marked's own elements.
 */
const PROSE = ":is(.markdown *)";
/** The same at (0,2,2), which ties the light theme's
 *  `html[data-theme] .markdown pre`. */
const PROSE_PRE = ":is(html .markdown pre)";

/** The wrapper's wrap toggle (lib/code-copy.ts) set to unwrapped: it reaches
 *  the nested <pre> and long string values. */
const UNWRAPPED = ':is([data-wrapped="false"] *)';
/** A node that is folded, and one that is open. */
const FOLDED = ':is([data-open="false"] > *)';
const OPEN_ROW_PART = ':is([data-open="true"] > * > *)';

/**
 * The block wears the code well (`md-code-well`, base-markdown.css) and stays
 * inside the copy control's wrapper, so the controls sit over its header at
 * the same top-right they take on a fence. Inside a message the prose rules
 * (`.markdown .md-code-well`, `.markdown pre`, `.markdown ul`) outrank one
 * StyleX class, so the values the tree replaces repeat under `prose`.
 *
 * The value inks are shiki's own for JSON (`jsonInk` in lib/blocks.stylex.ts,
 * pinned by json-tree-block.test.ts): a folded tree and the raw text under
 * the Raw toggle have to be the same colours or the toggle reads as a theme
 * change.
 */
const styles = stylex.create({
  block: {
    padding: { default: 0, [PROSE]: 0 },
    whiteSpace: { default: "normal", [PROSE]: "normal" },
    overflow: { default: "hidden", [PROSE]: "hidden" },
    fontFamily: { default: font.mono, [PROSE]: font.mono },
    fontSize: { default: richBlock.jsonSize, [PROSE]: richBlock.jsonSize },
    lineHeight: {
      default: richBlock.jsonLeading,
      [PROSE]: richBlock.jsonLeading,
    },
  },
  // The fence's own <pre> travels inside the block for the copy control and
  // the Raw view; while the tree shows it is out of layout entirely. Once
  // shown it is the block's content, not a second well inside the first.
  raw: {
    display: { default: null, ':is([data-view="tree"] > *)': "none" },
    margin: { default: 0, [PROSE_PRE]: 0 },
    borderWidth: { default: 0, [PROSE_PRE]: 0 },
    borderStyle: { default: "none", [PROSE_PRE]: "none" },
    borderColor: { default: "currentColor", [PROSE_PRE]: "currentColor" },
    borderRadius: { default: 0, [PROSE_PRE]: 0 },
    backgroundColor: { default: "transparent", [PROSE_PRE]: "transparent" },
    fontSize: { default: "inherit", [PROSE_PRE]: "inherit" },
    whiteSpace: { default: null, [UNWRAPPED]: "pre" },
    overflowWrap: { default: null, [UNWRAPPED]: "normal" },
  },
  // Header: the view toggle on the left, room for the wrapper's copy and
  // settings controls on the right (their width, base-markdown.css). Touch
  // grows those controls to 44px, so the header makes room for them.
  head: {
    "--code-pad-right": {
      default: richBlock.codePadRight,
      [richBlock.coarse]: richBlock.codePadRightCoarse,
    },
    display: "flex",
    alignItems: "center",
    gap: space.s10,
    minHeight: {
      default: richBlock.touch44,
      [richBlock.coarse]: richBlock.jsonHeadCoarse,
    },
    paddingBlock: space.s6,
    paddingLeft: space.s10,
    paddingRight: "var(--code-pad-right)",
    borderBottomWidth: stroke.hairline,
    borderBottomStyle: "solid",
    borderBottomColor: richBlock.codeWellLine,
    fontFamily: richBlock.sans,
    fontSize: text.meta,
    color: color.faint,
  },
  views: {
    display: "inline-flex",
    flex: "none",
    padding: space.s2,
    borderRadius: richBlock.viewsRadius,
    ["cornerShape"]: corner.squircle,
    backgroundColor: color.hover,
  },
  view: {
    minHeight: {
      default: richBlock.jsonView,
      [richBlock.coarse]: richBlock.jsonViewCoarse,
    },
    paddingBlock: space.s2,
    paddingInline: {
      default: richBlock.jsonViewPad,
      [richBlock.coarse]: space.s12,
    },
    borderWidth: 0,
    borderStyle: "none",
    borderRadius: radius.md,
    ["cornerShape"]: corner.squircle,
    backgroundColor: {
      default: "transparent",
      ':is([aria-pressed="true"])': color.segmentedKnob,
    },
    boxShadow: {
      default: null,
      ':is([aria-pressed="true"])': richBlock.knobEdge,
    },
    color: {
      default: color.dim,
      ":hover": color.fg,
      ':is([aria-pressed="true"])': color.fg,
    },
    font: "inherit",
    fontWeight: weight.medium,
    cursor: "pointer",
    transitionProperty: "background, color",
    transitionDuration: motion.micro,
    transitionTimingFunction: motion.ease,
    outline: { default: null, ":focus-visible": richBlock.focusAccent },
    outlineOffset: { default: null, ":focus-visible": focus.offset },
  },
  summary: {
    minWidth: 0,
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
  },
  // The tree. Every row leaves a caret slot on the left so keys line up
  // whether or not the row folds; nesting indents by a fixed step.
  body: {
    display: { default: null, ':is([data-view="raw"] > *)': "none" },
    paddingTop: space.s8,
    paddingInline: space.s12,
    paddingBottom: space.s10,
    overflowX: "auto",
  },
  list: {
    display: { default: null, [FOLDED]: "none" },
    margin: { default: 0, [PROSE]: 0 },
    padding: { default: 0, [PROSE]: 0 },
    listStyle: "none",
  },
  nestedList: {
    paddingLeft: { default: space.s16, [PROSE]: space.s16 },
  },
  node: { margin: { default: 0, [PROSE]: 0 } },
  // Touch: a folding row is a 44px target along its whole width, not only at
  // the caret. A leaf row is not a target, so it only opens up enough to read.
  row: {
    position: "relative",
    minHeight: {
      default: richBlock.jsonRow,
      [richBlock.coarse]: {
        default: richBlock.control28,
        ":is([data-open] > *)": richBlock.touch44,
      },
    },
    display: { default: null, [richBlock.coarse]: "flex" },
    alignItems: { default: null, [richBlock.coarse]: "center" },
    flexWrap: { default: null, [richBlock.coarse]: "wrap" },
    paddingLeft: richBlock.jsonRow,
    overflowWrap: "anywhere",
  },
  end: {
    display: {
      default: null,
      [richBlock.coarse]: "flex",
      [FOLDED]: "none",
    },
    alignItems: { default: null, [richBlock.coarse]: "center" },
    minHeight: { default: null, [richBlock.coarse]: richBlock.control28 },
    paddingLeft: richBlock.jsonRow,
  },
  caret: {
    position: "absolute",
    top: 0,
    left: { default: richBlock.caretNudge, [richBlock.coarse]: 0 },
    right: { default: null, [richBlock.coarse]: 0 },
    bottom: { default: null, [richBlock.coarse]: 0 },
    display: "grid",
    placeItems: "center",
    justifyItems: { default: null, [richBlock.coarse]: "start" },
    width: { default: richBlock.jsonRow, [richBlock.coarse]: "auto" },
    height: { default: richBlock.jsonRow, [richBlock.coarse]: "auto" },
    padding: 0,
    paddingLeft: { default: null, [richBlock.coarse]: richBlock.caretNudgeIn },
    borderWidth: 0,
    borderStyle: "none",
    borderRadius: richBlock.caretRadius,
    ["cornerShape"]: corner.squircle,
    // Hover only where there is one: on touch a tapped row would keep the
    // wash after the finger lifts.
    backgroundColor: {
      default: "transparent",
      ":hover": { default: null, [media.hover]: color.hover },
    },
    color: {
      default: color.faint,
      ":hover": { default: null, [media.hover]: color.fg },
    },
    cursor: "pointer",
    outline: { default: null, ":focus-visible": richBlock.focusAccent },
    outlineOffset: { default: null, ":focus-visible": focus.offset },
  },
  caretGlyph: {
    transitionProperty: "rotate",
    transitionDuration: motion.micro,
    transitionTimingFunction: motion.ease,
    rotate: { default: null, ':is([data-open="true"] > * > * > *)': "90deg" },
  },
  count: {
    display: { default: null, [OPEN_ROW_PART]: "none" },
    marginBlock: 0,
    marginInline: space.s6,
    fontFamily: richBlock.sans,
    fontSize: text.meta,
    color: color.faint,
  },
  close: { display: { default: null, [OPEN_ROW_PART]: "none" } },
  key: {
    color: {
      default: jsonInk.keyDark,
      ':is(html[data-theme="light"] *)': jsonInk.keyLight,
    },
  },
  index: { color: color.faint },
  // `pre` keeps the space after the colon when the row is a flex line on
  // touch, where each span is its own item and trailing space would drop.
  punct: { color: color.dim, whiteSpace: "pre" },
  string: {
    color: {
      default: jsonInk.stringDark,
      ':is(html[data-theme="light"] *)': jsonInk.stringLight,
    },
    whiteSpace: { default: "pre-wrap", [UNWRAPPED]: "pre" },
    overflowWrap: { default: null, [UNWRAPPED]: "normal" },
  },
  constant: {
    color: {
      default: jsonInk.constantDark,
      ':is(html[data-theme="light"] *)': jsonInk.constantLight,
    },
  },
});

/**
 * The class each part of the tree wears. The `md-json-*` hooks kept here are
 * the ones the block's own click handler and `setView` find nodes by.
 */
export const jsonTreeClass = {
  block: classString(codeStyles.well, styles.block),
  raw: classString(styles.raw),
  head: `md-json-head ${classString(styles.head)}`,
  views: classString(styles.views),
  view: `md-json-view ${classString(styles.view)}`,
  summary: classString(styles.summary),
  body: classString(styles.body),
  list: classString(styles.list),
  nestedList: classString(styles.list, styles.nestedList),
  node: `md-json-node ${classString(styles.node)}`,
  row: `md-json-row ${classString(styles.row)}`,
  end: classString(styles.end),
  caret: `md-json-caret ${classString(styles.caret)}`,
  caretGlyph: classString(styles.caretGlyph),
  count: classString(styles.count),
  key: classString(styles.key),
  index: classString(styles.index),
  punct: classString(styles.punct),
  close: classString(styles.punct, styles.close),
  string: classString(styles.string),
  constant: classString(styles.constant),
};
const c = jsonTreeClass;

/** A fence with more lines than this is worth folding. */
export const JSON_TREE_MIN_LINES = 30;
/** ... or more characters than this (minified JSON is one long line). */
export const JSON_TREE_MIN_CHARS = 1500;
/** Past this the tree would be heavier than the wall of text it replaces. */
export const JSON_TREE_MAX_CHARS = 200_000;
/** Containers at this depth and deeper start folded (root is depth 0). */
export const JSON_TREE_COLLAPSE_DEPTH = 2;
/** Rows rendered per container; the rest are counted in one closing row. */
export const JSON_TREE_MAX_CHILDREN = 500;

export type JsonNode =
  | { kind: "null" }
  | { kind: "boolean"; value: boolean }
  | { kind: "number"; value: number }
  | { kind: "string"; value: string }
  | { kind: "array"; items: JsonNode[] }
  | { kind: "object"; entries: [string, JsonNode][] };
export type JsonContainer = Extract<JsonNode, { kind: "array" | "object" }>;

/** The keys (or indices, as decimal strings) from the root to a node. Which
 *  one a step is follows from the node it is applied to. */
export type JsonPath = string[];

const jsonNodeSchema: z.ZodType<JsonNode> = z.lazy(() =>
  z.union([
    z.null().transform((): JsonNode => ({ kind: "null" })),
    z.boolean().transform((value): JsonNode => ({ kind: "boolean", value })),
    z.number().transform((value): JsonNode => ({ kind: "number", value })),
    z.string().transform((value): JsonNode => ({ kind: "string", value })),
    z
      .array(jsonNodeSchema)
      .transform((items): JsonNode => ({ kind: "array", items })),
    z.record(z.string(), jsonNodeSchema).transform((record): JsonNode => ({
      kind: "object",
      entries: Object.entries(record),
    })),
  ]),
);

const jsonPathSchema = z.array(z.string());

export function isJsonContainer(node: JsonNode): node is JsonContainer {
  return node.kind === "array" || node.kind === "object";
}

/** Whether a fence is big enough that a tree beats reading it as text. */
export function jsonWorthFolding(source: string): boolean {
  const text = source.trim();
  if (text.length > JSON_TREE_MAX_CHARS) return false;
  if (text.length > JSON_TREE_MIN_CHARS) return true;
  let lines = 1;
  for (let i = 0; i < text.length; i++) if (text[i] === "\n") lines++;
  return lines > JSON_TREE_MIN_LINES;
}

/** The fence as a tree, or null when it does not parse or is not an object
 *  or array: a bare string or number has nothing to fold. */
export function parseJsonTree(source: string): JsonContainer | null {
  let raw: unknown;
  try {
    raw = JSON.parse(source);
  } catch {
    return null;
  }
  const parsed = jsonNodeSchema.safeParse(raw);
  if (!parsed.success) return null;
  return isJsonContainer(parsed.data) ? parsed.data : null;
}

/** The node at `path` under `root`, or undefined when the path is off. */
export function jsonAtPath(
  root: JsonNode,
  path: JsonPath,
): JsonNode | undefined {
  let node: JsonNode | undefined = root;
  for (const step of path) {
    if (node === undefined) return undefined;
    if (node.kind === "array") {
      const index = Number(step);
      node = Number.isInteger(index) ? node.items[index] : undefined;
    } else if (node.kind === "object") {
      node = node.entries.find(([key]) => key === step)?.[1];
    } else {
      return undefined;
    }
  }
  return node;
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

/** What sits before a row's value: its object key or array index. */
export type RowLabel =
  | { kind: "key"; key: string }
  | { kind: "index"; index: number }
  | null;

function childRows(
  node: JsonContainer,
): { label: RowLabel; step: string; child: JsonNode }[] {
  return node.kind === "array"
    ? node.items.map((child, index) => ({
        label: { kind: "index", index },
        step: String(index),
        child,
      }))
    : node.entries.map(([key, child]) => ({
        label: { kind: "key", key },
        step: key,
        child,
      }));
}

function childCount(node: JsonContainer): number {
  return node.kind === "array" ? node.items.length : node.entries.length;
}

/** "12 keys", "1 item": the folded summary of a container. */
export function containerSummary(node: JsonContainer): string {
  const count = childCount(node);
  const noun = node.kind === "array" ? "item" : "key";
  return `${count} ${noun}${count === 1 ? "" : "s"}`;
}

const BARE_KEY = /^[A-Za-z_$][\w$]*$/;

function labelHtml(label: RowLabel): string {
  if (label === null) return "";
  if (label.kind === "index")
    return `<span class="${c.index}">${label.index}</span><span class="${c.punct}">: </span>`;
  const text = BARE_KEY.test(label.key) ? label.key : JSON.stringify(label.key);
  return `<span class="${c.key}">${escapeHtml(text)}</span><span class="${c.punct}">: </span>`;
}

function leafHtml(node: Exclude<JsonNode, JsonContainer>): string {
  switch (node.kind) {
    case "string":
      return `<span class="${c.string}">${escapeHtml(JSON.stringify(node.value))}</span>`;
    case "number":
      return `<span class="${c.constant}">${String(node.value)}</span>`;
    case "boolean":
      return `<span class="${c.constant}">${String(node.value)}</span>`;
    case "null":
      return `<span class="${c.constant}">null</span>`;
  }
}

/** The rows for a container's children. `path` and `depth` are the
 *  container's own. */
export function renderJsonChildrenHtml(
  node: JsonContainer,
  path: JsonPath,
  depth: number,
): string {
  const rows = childRows(node);
  let html = "";
  for (const { label, step, child } of rows.slice(0, JSON_TREE_MAX_CHILDREN)) {
    html += renderJsonNodeHtml(child, label, [...path, step], depth + 1);
  }
  const rest = rows.length - JSON_TREE_MAX_CHILDREN;
  if (rest > 0) {
    html += `<li class="${c.node}"><div class="${c.row}"><span class="${c.count}">${rest} more in the raw view</span></div></li>`;
  }
  return html;
}

/**
 * One node as a list item. A container at or past the collapse depth starts
 * folded with its children left unrendered (`data-lazy`), so a big document
 * costs only the rows that are visible.
 */
export function renderJsonNodeHtml(
  node: JsonNode,
  label: RowLabel,
  path: JsonPath,
  depth: number,
): string {
  if (!isJsonContainer(node)) {
    return `<li class="${c.node}" data-kind="${node.kind}"><div class="${c.row}">${labelHtml(label)}${leafHtml(node)}</div></li>`;
  }
  const [open, close] = node.kind === "array" ? ["[", "]"] : ["{", "}"];
  if (childCount(node) === 0) {
    return `<li class="${c.node}" data-kind="${node.kind}"><div class="${c.row}">${labelHtml(label)}<span class="${c.punct}">${open}${close}</span></div></li>`;
  }
  const expanded = depth < JSON_TREE_COLLAPSE_DEPTH;
  const pathAttr = escapeHtml(JSON.stringify(path));
  const caret = buttonMarkup(
    c.caret,
    {
      "aria-expanded": String(expanded),
      "aria-label": expanded ? "Collapse" : "Expand",
    },
    chevronRightIconMarkup(undefined, c.caretGlyph),
  );
  const summary =
    `<span class="${c.punct}">${open}</span>` +
    `<span class="${c.count}">${containerSummary(node)}</span>` +
    `<span class="${c.close}">${close}</span>`;
  const children = expanded
    ? `<ul class="${c.nestedList}">${renderJsonChildrenHtml(node, path, depth)}</ul>`
    : "";
  return (
    `<li class="${c.node}" data-kind="${node.kind}" data-open="${expanded}"${expanded ? "" : " data-lazy"} data-path="${pathAttr}">` +
    `<div class="${c.row}">${caret}${labelHtml(label)}${summary}</div>` +
    children +
    `<div class="${c.end}"><span class="${c.punct}">${close}</span></div>` +
    `</li>`
  );
}

/** The whole tree, root expanded. */
export function renderJsonTreeHtml(root: JsonContainer): string {
  return `<ul class="${c.list}">${renderJsonNodeHtml(root, null, [], 0)}</ul>`;
}

/** The header: the Tree / Raw toggle and the root's summary. */
export function renderJsonHeadHtml(root: JsonContainer): string {
  return (
    `<div class="${c.head}">` +
    `<div class="${c.views}" role="group" aria-label="View">` +
    buttonMarkup(
      c.view,
      { "data-view": "tree", "aria-pressed": "true" },
      "Tree",
    ) +
    buttonMarkup(
      c.view,
      { "data-view": "raw", "aria-pressed": "false" },
      "Raw",
    ) +
    `</div>` +
    `<span class="${c.summary}">${containerSummary(root)}</span>` +
    `</div>`
  );
}

/** Parse a node's `data-path` back into a path. */
export function parseJsonPath(raw: string | undefined): JsonPath | null {
  if (!raw) return null;
  try {
    const parsed = jsonPathSchema.safeParse(JSON.parse(raw));
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}

let highlightPromise: Promise<
  typeof import("../components/CodeHighlight")
> | null = null;
function loadHighlight() {
  highlightPromise ??= import("../components/CodeHighlight");
  return highlightPromise;
}

/**
 * Swap the block's plain <pre> for shiki's on the first switch to Raw. The
 * body's own highlighter skipped this fence because the tree claimed it.
 */
async function highlightRaw(
  block: HTMLElement,
  source: string,
  root: HTMLElement,
  alive: () => boolean,
): Promise<void> {
  const m = await loadHighlight().catch(() => null);
  const out = m
    ? await m.highlightToHtml(source, "json").catch(() => null)
    : null;
  if (!out || !alive() || !root.contains(block)) return;
  const tpl = document.createElement("template");
  tpl.innerHTML = out;
  const shikiPre = tpl.content.firstElementChild;
  const plain = block.querySelector(":scope > pre");
  if (!(shikiPre instanceof HTMLElement) || !plain) return;
  shikiPre.classList.add("md-code", ...MD.pre.split(" "), ...c.raw.split(" "));
  shikiPre
    .querySelector(":scope > code")
    ?.classList.add(...MD.blockCode.split(" "));
  // The well is the block's; keep only shiki's ink (see MarkdownBody).
  shikiPre.style.backgroundColor = "";
  plain.replaceWith(shikiPre);
}

function setView(block: HTMLElement, view: "tree" | "raw"): void {
  block.dataset.view = view;
  for (const button of Array.from(
    block.querySelectorAll<HTMLElement>(":scope > .md-json-head .md-json-view"),
  )) {
    button.setAttribute("aria-pressed", String(button.dataset.view === view));
  }
}

function toggleNode(
  li: HTMLElement,
  caret: HTMLElement,
  root: JsonContainer,
): void {
  const open = li.dataset.open !== "true";
  if (open && li.hasAttribute("data-lazy")) {
    const path = parseJsonPath(li.dataset.path);
    const node = path ? jsonAtPath(root, path) : undefined;
    if (!path || node === undefined || !isJsonContainer(node)) return;
    const list = document.createElement("ul");
    list.className = c.nestedList;
    list.innerHTML = renderJsonChildrenHtml(node, path, path.length);
    li.querySelector(":scope > .md-json-row")?.after(list);
    li.removeAttribute("data-lazy");
  }
  li.dataset.open = String(open);
  caret.setAttribute("aria-expanded", String(open));
  caret.setAttribute("aria-label", open ? "Collapse" : "Expand");
}

export const jsonTreeUpgrader: FenceUpgrader = {
  langs: ["json"],
  keepsCodeControls: true,
  async upgrade({ pre, source, root, alive }) {
    if (!jsonWorthFolding(source)) return false;
    const tree = parseJsonTree(source);
    if (!tree) return false;
    // The copy control's wrapper is attached in the effect after the upgrade
    // pass starts (see fence-upgraders.ts), so the fence has to be replaced
    // after this pass yields, or the wrapper forms around the hidden <pre>
    // inside the block instead of around the block.
    await Promise.resolve();
    if (!alive() || !root.contains(pre)) return false;
    const block = document.createElement("div");
    block.className = `md-code-well ${c.block}`;
    block.dataset.view = "tree";
    block.innerHTML =
      renderJsonHeadHtml(tree) +
      `<div class="${c.body}">${renderJsonTreeHtml(tree)}</div>`;
    let highlighted = false;
    block.addEventListener("click", (event) => {
      const target = event.target instanceof Element ? event.target : null;
      if (!target) return;
      const viewButton = target.closest<HTMLElement>("button.md-json-view");
      if (viewButton && block.contains(viewButton)) {
        const view = viewButton.dataset.view === "raw" ? "raw" : "tree";
        setView(block, view);
        if (view === "raw" && !highlighted) {
          highlighted = true;
          void highlightRaw(block, source, root, alive);
        }
        return;
      }
      const caret = target.closest<HTMLElement>("button.md-json-caret");
      const li = caret?.closest<HTMLElement>("li.md-json-node");
      if (caret && li && block.contains(li)) toggleNode(li, caret, tree);
    });
    pre.classList.add(...c.raw.split(" "));
    pre.replaceWith(block);
    block.append(pre);
    return true;
  },
};
