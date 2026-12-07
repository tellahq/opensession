/**
 * Markdown <-> page document (ProseMirror JSON) for Docs.
 *
 * Files are the record: a page is an Obsidian-flavoured Markdown file and the
 * editor model is derived from it. Two rules keep files stable:
 *
 * - Nothing is dropped. Markdown with no editor block (raw HTML, link
 *   reference definitions, anything unrecognised) becomes a raw block or raw
 *   inline node holding the source.
 * - Untouched blocks keep their bytes. `parseMarkdown` returns the source of
 *   every top-level block; `serializeMarkdown` writes that source back for a
 *   block whose content did not change, so editing one paragraph never
 *   reformats the rest of the page.
 *
 * Line breaks follow Obsidian: a single newline inside a paragraph is a line
 * break, not a space.
 */

import {
  Marked,
  type Token,
  type Tokens,
  type TokenizerExtension,
} from "marked";

export type JSONMark = { type: string; attrs?: Record<string, unknown> };
export type JSONNode = {
  type: string;
  attrs?: Record<string, unknown>;
  content?: JSONNode[];
  marks?: JSONMark[];
  text?: string;
};

export interface ParsedBlock {
  node: JSONNode;
  /** The block's Markdown, without trailing blank lines. */
  raw: string;
}

export interface ParsedPage {
  /** YAML between the leading `---` fences, without them, or null. */
  frontmatter: string | null;
  doc: JSONNode;
  /** Top-level blocks that map one to one onto their source. */
  blocks: ParsedBlock[];
}

// ---------------------------------------------------------------------------
// Lexer

const blockMath: TokenizerExtension = {
  name: "blockMath",
  level: "block",
  start: (src) => src.match(/^\$\$/m)?.index,
  tokenizer(src) {
    const match = /^\$\$([\s\S]+?)\$\$[ \t]*(?:\n+|$)/.exec(src);
    if (!match) return undefined;
    return { type: "blockMath", raw: match[0], text: match[1].trim() };
  },
};

const inlineMath: TokenizerExtension = {
  name: "inlineMath",
  level: "inline",
  start: (src) => src.indexOf("$"),
  tokenizer(src) {
    const match = /^\$(?![\s$])([^$\n]+?)(?<!\s)\$(?![\d$])/.exec(src);
    if (!match) return undefined;
    return { type: "inlineMath", raw: match[0], text: match[1] };
  },
};

const wikiLink: TokenizerExtension = {
  name: "wikiLink",
  level: "inline",
  start: (src) => {
    const index = src.indexOf("[[");
    if (index > 0 && src[index - 1] === "!") return index - 1;
    return index;
  },
  tokenizer(src) {
    const match = /^(!?)\[\[([^\]\n|]+)(?:\|([^\]\n]*))?\]\]/.exec(src);
    if (!match) return undefined;
    return {
      type: "wikiLink",
      raw: match[0],
      embed: match[1] === "!",
      target: match[2].trim(),
      label: match[3] ?? null,
    };
  },
};

const lexer = new Marked({
  gfm: true,
  extensions: [blockMath, inlineMath, wikiLink],
});

// ---------------------------------------------------------------------------
// Parse

const ENTITIES: Record<string, string> = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
  nbsp: " ",
};

function decodeEntities(text: string): string {
  return text.replace(
    /&(#x[0-9a-f]+|#\d+|[a-z]+);/gi,
    (whole, body: string) => {
      if (body[0] === "#") {
        const code =
          body[1] === "x" || body[1] === "X"
            ? Number.parseInt(body.slice(2), 16)
            : Number.parseInt(body.slice(1), 10);
        return Number.isFinite(code) && code > 0 && code < 0x110000
          ? String.fromCodePoint(code)
          : whole;
      }
      return ENTITIES[body.toLowerCase()] ?? whole;
    },
  );
}

const IMAGE_EXT = /\.(png|jpe?g|gif|webp|svg|avif|bmp)$/i;

export function isImagePath(path: string): boolean {
  return IMAGE_EXT.test(path.split(/[?#]/)[0] ?? "");
}

function paragraph(content: JSONNode[]): JSONNode {
  return content.length
    ? { type: "paragraph", content }
    : { type: "paragraph" };
}

function rawBlock(source: string): JSONNode {
  return { type: "rawBlock", attrs: { source: source.replace(/\s+$/, "") } };
}

function textNode(text: string, marks: JSONMark[]): JSONNode[] {
  if (!text) return [];
  // A newline inside a paragraph is a line break (Obsidian's default).
  const parts = text.split("\n");
  const out: JSONNode[] = [];
  parts.forEach((part, i) => {
    if (i > 0) out.push({ type: "hardBreak" });
    if (part)
      out.push(
        marks.length
          ? { type: "text", text: part, marks }
          : { type: "text", text: part },
      );
  });
  return out;
}

/** An image found inline: lifted out of its paragraph into a block. */
type Lifted = { lifted: JSONNode };

function imageFromHtml(html: string): JSONNode | null {
  const match = /^<img\b([^>]*?)\/?>\s*$/i.exec(html.trim());
  if (!match) return null;
  const attrs: Record<string, string> = {};
  for (const m of match[1].matchAll(
    /([a-z-]+)\s*=\s*("([^"]*)"|'([^']*)'|([^\s>]+))/gi,
  ))
    attrs[m[1].toLowerCase()] = decodeEntities(m[3] ?? m[4] ?? m[5] ?? "");
  if (!attrs.src) return null;
  const width = Number.parseInt(attrs.width ?? "", 10);
  return {
    type: "image",
    attrs: {
      src: attrs.src,
      alt: attrs.alt ?? null,
      title: attrs.title ?? null,
      ...(Number.isFinite(width) && width > 0 ? { width } : {}),
    },
  };
}

function inlineNodes(
  tokens: Token[] | undefined,
  marks: JSONMark[],
): Array<JSONNode | Lifted> {
  const out: Array<JSONNode | Lifted> = [];
  let underline = 0;
  const withUnderline = () =>
    underline > 0 ? [...marks, { type: "underline" }] : marks;
  for (const token of tokens ?? []) {
    const current = withUnderline();
    switch (token.type) {
      case "text": {
        const t = token as Tokens.Text;
        if (t.tokens?.length) out.push(...inlineNodes(t.tokens, current));
        else out.push(...textNode(decodeEntities(t.text), current));
        break;
      }
      case "escape":
        out.push(...textNode((token as Tokens.Escape).text, current));
        break;
      case "strong":
        out.push(
          ...inlineNodes((token as Tokens.Strong).tokens, [
            ...current,
            { type: "bold" },
          ]),
        );
        break;
      case "em":
        out.push(
          ...inlineNodes((token as Tokens.Em).tokens, [
            ...current,
            { type: "italic" },
          ]),
        );
        break;
      case "del":
        out.push(
          ...inlineNodes((token as Tokens.Del).tokens, [
            ...current,
            { type: "strike" },
          ]),
        );
        break;
      case "codespan": {
        const text = decodeEntities((token as Tokens.Codespan).text);
        if (text)
          out.push({
            type: "text",
            text,
            marks: [...current, { type: "code" }],
          });
        break;
      }
      case "link": {
        const t = token as Tokens.Link;
        out.push(
          ...inlineNodes(t.tokens, [
            ...current,
            { type: "link", attrs: { href: t.href, title: t.title ?? null } },
          ]),
        );
        break;
      }
      case "image": {
        const t = token as Tokens.Image;
        out.push({
          lifted: {
            type: "image",
            attrs: { src: t.href, alt: t.text || null, title: t.title ?? null },
          },
        });
        break;
      }
      case "br":
        out.push({ type: "hardBreak" });
        break;
      case "html": {
        const raw = (token as Tokens.HTML).raw;
        if (/^<u\s*>$/i.test(raw)) underline += 1;
        else if (/^<\/u\s*>$/i.test(raw))
          underline = Math.max(0, underline - 1);
        else if (/^<br\s*\/?>$/i.test(raw)) out.push({ type: "hardBreak" });
        else {
          const image = imageFromHtml(raw);
          if (image) out.push({ lifted: image });
          else out.push({ type: "rawInline", attrs: { source: raw } });
        }
        break;
      }
      case "inlineMath":
        out.push({
          type: "inlineMath",
          attrs: { latex: (token as unknown as { text: string }).text },
        });
        break;
      case "wikiLink": {
        const t = token as unknown as {
          raw: string;
          embed: boolean;
          target: string;
          label: string | null;
        };
        if (t.embed && isImagePath(t.target)) {
          const width = Number.parseInt(t.label ?? "", 10);
          out.push({
            lifted: {
              type: "image",
              attrs: {
                src: t.target,
                alt: null,
                title: null,
                wiki: true,
                ...(Number.isFinite(width) && width > 0 ? { width } : {}),
              },
            },
          });
        } else if (t.embed)
          out.push({ type: "rawInline", attrs: { source: t.raw } });
        else
          out.push({
            type: "wikiLink",
            attrs: { target: t.target, label: t.label },
          });
        break;
      }
      default:
        out.push(...textNode(decodeEntities(token.raw), current));
    }
  }
  return out;
}

function isLifted(node: JSONNode | Lifted): node is Lifted {
  return "lifted" in node;
}

/** Inline content of one paragraph, with images lifted into blocks. */
function paragraphBlocks(tokens: Token[] | undefined): JSONNode[] {
  const nodes = inlineNodes(tokens, []);
  const blocks: JSONNode[] = [];
  let run: JSONNode[] = [];
  const flush = () => {
    // Drop line breaks left at the edge of a run by a lifted image.
    while (run[0]?.type === "hardBreak") run.shift();
    while (run.at(-1)?.type === "hardBreak") run.pop();
    const blank = run.every((n) => n.type === "text" && !n.text?.trim());
    if (run.length && !blank) blocks.push(paragraph(run));
    run = [];
  };
  for (const node of nodes) {
    if (isLifted(node)) {
      flush();
      blocks.push(node.lifted);
    } else run.push(node);
  }
  flush();
  return blocks.length ? blocks : [paragraph([])];
}

/** Inline content where a block cannot be lifted out (headings, cells). */
function inlineOnly(tokens: Token[] | undefined): JSONNode[] {
  return inlineNodes(tokens, []).map((node) =>
    isLifted(node)
      ? {
          type: "text",
          text: `![${String(node.lifted.attrs?.alt ?? "")}](${String(node.lifted.attrs?.src ?? "")})`,
        }
      : node,
  );
}

const CALLOUT_HEAD = /^\[!([A-Za-z][\w-]*)\]([+-])?[ \t]*(.*)$/;

function calloutBlock(text: string): JSONNode | null {
  const newline = text.indexOf("\n");
  const head = newline === -1 ? text : text.slice(0, newline);
  const match = CALLOUT_HEAD.exec(head.trim());
  if (!match) return null;
  const body = newline === -1 ? "" : text.slice(newline + 1);
  const content = body.trim() ? blocksOf(lexer.lexer(body)) : [paragraph([])];
  return {
    type: "callout",
    attrs: {
      kind: match[1].toLowerCase(),
      title: match[3].trim() || null,
      fold: match[2] ?? null,
    },
    content,
  };
}

function listItemContent(tokens: Token[]): JSONNode[] {
  const blocks = blocksOf(tokens);
  // A list item starts with a paragraph in the editor model.
  if (blocks[0]?.type !== "paragraph") blocks.unshift(paragraph([]));
  return blocks;
}

function listBlock(token: Tokens.List): JSONNode {
  const task = token.items.some((item) => item.task);
  if (task)
    return {
      type: "taskList",
      content: token.items.map((item) => ({
        type: "taskItem",
        attrs: { checked: !!item.checked },
        content: listItemContent(item.tokens),
      })),
    };
  const start = typeof token.start === "number" ? token.start : 1;
  return {
    type: token.ordered ? "orderedList" : "bulletList",
    ...(token.ordered && start !== 1 ? { attrs: { start } } : {}),
    content: token.items.map((item) => ({
      type: "listItem",
      content: listItemContent(item.tokens),
    })),
  };
}

function cellBlock(cell: Tokens.TableCell, header: boolean): JSONNode {
  return {
    type: header ? "tableHeader" : "tableCell",
    ...(cell.align ? { attrs: { align: cell.align } } : {}),
    content: [paragraph(inlineOnly(cell.tokens))],
  };
}

function tableBlock(token: Tokens.Table): JSONNode {
  return {
    type: "table",
    content: [
      {
        type: "tableRow",
        content: token.header.map((cell) => cellBlock(cell, true)),
      },
      ...token.rows.map((row) => ({
        type: "tableRow",
        content: row.map((cell) => cellBlock(cell, false)),
      })),
    ],
  };
}

const DETAILS =
  /^<details(\s+open(?:=["']?[^"'>]*["']?)?)?\s*>\s*<summary>([\s\S]*?)<\/summary>([\s\S]*)<\/details>\s*$/i;

function detailsBlock(source: string): JSONNode | null {
  const match = DETAILS.exec(source.trim());
  if (!match) return null;
  const summaryTokens = lexer.lexer(match[2].trim());
  const summaryInline =
    summaryTokens[0]?.type === "paragraph"
      ? inlineOnly((summaryTokens[0] as Tokens.Paragraph).tokens)
      : [];
  const body = match[3].replace(/^\n+|\s+$/g, "");
  const content = body ? blocksOf(lexer.lexer(body)) : [paragraph([])];
  return {
    type: "details",
    attrs: { open: !!match[1] },
    content: [
      { type: "detailsSummary", content: summaryInline },
      {
        type: "detailsContent",
        content: content.length ? content : [paragraph([])],
      },
    ],
  };
}

function countTag(source: string, tag: RegExp): number {
  return source.match(tag)?.length ?? 0;
}

/** Group tokens that together make one block (an HTML `<details>`). */
function groupTokens(tokens: Token[]): Array<{ tokens: Token[]; raw: string }> {
  const groups: Array<{ tokens: Token[]; raw: string }> = [];
  for (let i = 0; i < tokens.length; i++) {
    const token = tokens[i];
    if (token.type === "html" && /^\s*<details[\s>]/i.test(token.raw)) {
      let depth = 0;
      let raw = "";
      let j = i;
      for (; j < tokens.length; j++) {
        raw += tokens[j].raw;
        if (tokens[j].type === "html" || tokens[j].type === "paragraph") {
          depth += countTag(tokens[j].raw, /<details[\s>]/gi);
          depth -= countTag(tokens[j].raw, /<\/details\s*>/gi);
        }
        if (depth <= 0) break;
      }
      if (j < tokens.length) {
        groups.push({ tokens: tokens.slice(i, j + 1), raw });
        i = j;
        continue;
      }
    }
    groups.push({ tokens: [token], raw: token.raw });
  }
  return groups;
}

function blockOf(group: { tokens: Token[]; raw: string }): JSONNode[] {
  if (group.tokens.length > 1) {
    const details = detailsBlock(group.raw);
    return [details ?? rawBlock(group.raw)];
  }
  const token = group.tokens[0];
  switch (token.type) {
    case "space":
      return [];
    case "paragraph":
      return paragraphBlocks((token as Tokens.Paragraph).tokens);
    case "text": {
      const t = token as Tokens.Text;
      return paragraphBlocks(t.tokens ?? lexer.Lexer.lexInline(t.text));
    }
    case "heading": {
      const t = token as Tokens.Heading;
      const content = inlineOnly(t.tokens);
      return [
        {
          type: "heading",
          attrs: { level: Math.min(6, Math.max(1, t.depth)) },
          ...(content.length ? { content } : {}),
        },
      ];
    }
    case "code": {
      const t = token as Tokens.Code;
      return [
        {
          type: "codeBlock",
          attrs: { language: t.lang?.trim() || null },
          ...(t.text ? { content: [{ type: "text", text: t.text }] } : {}),
        },
      ];
    }
    case "blockquote": {
      const t = token as Tokens.Blockquote;
      const callout = calloutBlock(t.text);
      if (callout) return [callout];
      const content = blocksOf(t.tokens);
      return [
        {
          type: "blockquote",
          content: content.length ? content : [paragraph([])],
        },
      ];
    }
    case "list":
      return [listBlock(token as Tokens.List)];
    case "table":
      return [tableBlock(token as Tokens.Table)];
    case "hr":
      return [{ type: "horizontalRule" }];
    case "html": {
      const details = detailsBlock(token.raw);
      if (details) return [details];
      const image = imageFromHtml(token.raw);
      return [image ?? rawBlock(token.raw)];
    }
    case "blockMath":
      return [
        {
          type: "blockMath",
          attrs: { latex: (token as unknown as { text: string }).text },
        },
      ];
    default:
      return token.raw.trim() ? [rawBlock(token.raw)] : [];
  }
}

function blocksOf(tokens: Token[]): JSONNode[] {
  return groupTokens(tokens).flatMap(blockOf);
}

const FRONTMATTER = /^---[ \t]*\r?\n([\s\S]*?)\r?\n---[ \t]*(?:\r?\n|$)/;

/** Split a file into frontmatter and body. */
export function splitFrontmatter(source: string): {
  frontmatter: string | null;
  body: string;
} {
  const match = FRONTMATTER.exec(source);
  if (!match) return { frontmatter: null, body: source };
  return { frontmatter: match[1], body: source.slice(match[0].length) };
}

/**
 * Markdown the lexer consumed without a token (link reference definitions)
 * sits between the tokens' sources. Find each token in the body and turn
 * anything skipped into a raw block so it is kept.
 */
function withGaps(body: string, tokens: Token[]): Token[] {
  const out: Token[] = [];
  let cursor = 0;
  for (const token of tokens) {
    const at = token.raw ? body.indexOf(token.raw, cursor) : -1;
    if (at > cursor) {
      const gap = body.slice(cursor, at);
      if (gap.trim()) out.push({ type: "gap", raw: gap } as unknown as Token);
    }
    out.push(token);
    if (at >= 0) cursor = at + token.raw.length;
  }
  const rest = body.slice(cursor);
  if (rest.trim()) out.push({ type: "gap", raw: rest } as unknown as Token);
  return out;
}

export function parseMarkdown(source: string): ParsedPage {
  const normalized = source.replace(/\r\n?/g, "\n");
  const { frontmatter, body } = splitFrontmatter(normalized);
  const tokens = withGaps(body, lexer.lexer(body));
  const blocks: ParsedBlock[] = [];
  const content: JSONNode[] = [];
  for (const group of groupTokens(tokens)) {
    const nodes = blockOf(group);
    content.push(...nodes);
    if (nodes.length === 1)
      blocks.push({ node: nodes[0], raw: group.raw.replace(/\s+$/, "") });
  }
  return {
    frontmatter,
    doc: { type: "doc", content: content.length ? content : [paragraph([])] },
    blocks,
  };
}

// ---------------------------------------------------------------------------
// Serialize

/** Mark nesting from outside in: code is innermost because it is literal. */
const MARK_ORDER = ["link", "bold", "italic", "strike", "underline", "code"];

function markRank(mark: JSONMark): number {
  const index = MARK_ORDER.indexOf(mark.type);
  return index === -1 ? MARK_ORDER.length : index;
}

function sameMark(a: JSONMark, b: JSONMark): boolean {
  return (
    a.type === b.type &&
    JSON.stringify(a.attrs ?? {}) === JSON.stringify(b.attrs ?? {})
  );
}

function escapeUrl(url: string): string {
  return /[\s()<>]/.test(url)
    ? `<${url.replace(/[<>]/g, (c) => encodeURIComponent(c))}>`
    : url;
}

function escapeTitle(title: string): string {
  return title.replace(/"/g, '\\"');
}

function openMark(mark: JSONMark): string {
  switch (mark.type) {
    case "bold":
      return "**";
    case "italic":
      return "*";
    case "strike":
      return "~~";
    case "underline":
      return "<u>";
    case "link":
      return "[";
    default:
      return "";
  }
}

function closeMark(mark: JSONMark): string {
  switch (mark.type) {
    case "bold":
      return "**";
    case "italic":
      return "*";
    case "strike":
      return "~~";
    case "underline":
      return "</u>";
    case "link": {
      const href = String(mark.attrs?.href ?? "");
      const title = mark.attrs?.title
        ? ` "${escapeTitle(String(mark.attrs.title))}"`
        : "";
      return `](${escapeUrl(href)}${title})`;
    }
    default:
      return "";
  }
}

/** Escape text so it reads back as the same text. */
function escapeText(text: string, inTable: boolean): string {
  let out = text
    .replace(/[\\`*~[\]]/g, "\\$&")
    .replace(/(^|[^\p{L}\p{N}])_|_(?=[^\p{L}\p{N}]|$)/gu, (match) =>
      match.replace("_", "\\_"),
    )
    .replace(/<(?=[a-zA-Z/!?])/g, "\\<")
    .replace(/&(?=#?[a-zA-Z0-9]+;)/g, "&amp;")
    .replace(/\$(?=[^\s$\d])/g, "\\$");
  if (inTable) out = out.replace(/\|/g, "\\|");
  return out;
}

/** Escape what would start a different block at the start of a line. */
function escapeLineStart(line: string): string {
  return line
    .replace(/^(\s*)(#{1,6})(?=\s|$)/, "$1\\$2")
    .replace(/^(\s*)([>+-])(?=\s|$)/, "$1\\$2")
    .replace(/^(\s*)(\d+)([.)])(?=\s|$)/, "$1$2\\$3")
    .replace(/^(\s*)(={3,}|-{3,})\s*$/, "$1\\$2");
}

function codeSpan(text: string): string {
  const longest = Math.max(
    0,
    ...[...text.matchAll(/`+/g)].map((m) => m[0].length),
  );
  const fence = "`".repeat(longest + 1);
  const pad =
    text.startsWith("`") || text.endsWith("`") || /^\s.*\s$/.test(text)
      ? " "
      : "";
  return `${fence}${pad}${text}${pad}${fence}`;
}

function isBareUrl(text: string): boolean {
  return /^https?:\/\/[^\s<>()]+$/.test(text);
}

function inlineMarkdown(
  nodes: JSONNode[] | undefined,
  inTable = false,
): string {
  const list = nodes ?? [];
  let out = "";
  const stack: JSONMark[] = [];
  const sortedMarks = (node: JSONNode) =>
    [...(node.marks ?? [])].sort((a, b) => markRank(a) - markRank(b));

  const closeTo = (keep: number) => {
    while (stack.length > keep) out += closeMark(stack.pop()!);
  };

  for (let i = 0; i < list.length; i++) {
    const node = list[i];
    const marks = node.type === "text" ? sortedMarks(node) : [];
    // How many open marks this node keeps.
    let keep = 0;
    while (
      keep < stack.length &&
      keep < marks.length &&
      sameMark(stack[keep], marks[keep])
    )
      keep++;

    if (node.type !== "text") {
      closeTo(0);
      switch (node.type) {
        case "hardBreak":
          out += inTable ? "<br>" : "\n";
          break;
        case "wikiLink": {
          const label = node.attrs?.label ? `|${String(node.attrs.label)}` : "";
          out += `[[${String(node.attrs?.target ?? "")}${label}]]`;
          break;
        }
        case "inlineMath":
          out += `$${String(node.attrs?.latex ?? "")}$`;
          break;
        case "rawInline":
          out += String(node.attrs?.source ?? "");
          break;
        case "image":
          out += imageMarkdown(node);
          break;
        default:
          break;
      }
      continue;
    }

    const text = node.text ?? "";
    const code = marks.some((m) => m.type === "code");
    // A bare URL linked to itself is written bare (GFM autolink).
    const linkMark = marks.find((m) => m.type === "link");
    const autolink =
      linkMark &&
      marks.length === 1 &&
      !linkMark.attrs?.title &&
      String(linkMark.attrs?.href ?? "") === text &&
      isBareUrl(text);

    if (autolink) {
      // Self-contained: nothing stays open around a bare URL.
      closeTo(0);
      out += text;
      continue;
    }
    closeTo(keep);
    // Keep whitespace outside the delimiters that open here.
    const lead = code ? "" : (/^\s+/.exec(text)?.[0] ?? "");
    let body = text.slice(lead.length);
    const next = list[i + 1];
    const nextMarks = next?.type === "text" ? sortedMarks(next) : [];
    let nextKeep = 0;
    while (
      nextKeep < marks.length &&
      nextKeep < nextMarks.length &&
      sameMark(marks[nextKeep], nextMarks[nextKeep])
    )
      nextKeep++;
    const closesAfter = nextKeep < marks.length;
    const trail = code || !closesAfter ? "" : (/\s+$/.exec(body)?.[0] ?? "");
    if (trail) body = body.slice(0, body.length - trail.length);

    if (marks.length > keep && lead) out += escapeText(lead, inTable);
    for (let m = keep; m < marks.length; m++) {
      if (marks[m].type === "code") continue;
      out += openMark(marks[m]);
      stack.push(marks[m]);
    }
    if (marks.length <= keep && lead) out += escapeText(lead, inTable);
    if (code) {
      const literal = inTable ? body.replace(/\|/g, "\\|") : body;
      out += codeSpan(literal);
    } else {
      out += escapeText(body, inTable);
    }
    if (trail) {
      closeTo(nextKeep);
      out += escapeText(trail, inTable);
    }
  }
  closeTo(0);
  return out
    .split("\n")
    .map((line, index) =>
      index === 0 || !inTable ? escapeLineStart(line) : line,
    )
    .join("\n");
}

function imageMarkdown(node: JSONNode): string {
  const attrs = node.attrs ?? {};
  const src = String(attrs.src ?? "");
  const width =
    typeof attrs.width === "number" && attrs.width > 0
      ? Math.round(attrs.width)
      : null;
  if (attrs.wiki) return `![[${src}${width ? `|${width}` : ""}]]`;
  const alt = String(attrs.alt ?? "");
  if (width) {
    const altAttr = alt ? ` alt="${alt.replace(/"/g, "&quot;")}"` : "";
    return `<img src="${src.replace(/"/g, "&quot;")}"${altAttr} width="${width}">`;
  }
  const title = attrs.title ? ` "${escapeTitle(String(attrs.title))}"` : "";
  return `![${alt.replace(/([[\]\\])/g, "\\$1")}](${escapeUrl(src)}${title})`;
}

function indent(text: string, prefix: string, first = prefix): string {
  return text
    .split("\n")
    .map((line, i) => (i === 0 ? first + line : line ? prefix + line : line))
    .join("\n");
}

function quote(text: string): string {
  return text
    .split("\n")
    .map((line) => (line ? `> ${line}` : ">"))
    .join("\n");
}

function isTightItem(item: JSONNode): boolean {
  const content = item.content ?? [];
  return (
    content[0]?.type === "paragraph" &&
    content
      .slice(1)
      .every((child) =>
        ["bulletList", "orderedList", "taskList"].includes(child.type),
      )
  );
}

function listMarkdown(
  node: JSONNode,
  preserve?: Preserve,
  alternate = false,
): string {
  const items = node.content ?? [];
  const tight = items.every(isTightItem);
  const start = typeof node.attrs?.start === "number" ? node.attrs.start : 1;
  return items
    .map((item, index) => {
      // Two lists in a row would read back as one; the second switches its
      // delimiter, which CommonMark treats as a new list.
      const bullet = alternate ? "*" : "-";
      let marker = `${bullet} `;
      if (node.type === "orderedList")
        marker = `${start + index}${alternate ? ")" : "."} `;
      if (node.type === "taskList")
        marker = item.attrs?.checked ? `${bullet} [x] ` : `${bullet} [ ] `;
      const width = node.type === "orderedList" ? marker.length : 2;
      const children = item.content ?? [];
      const nested = alternation(children);
      const body = children
        .map((child, i) => {
          const text = blockMarkdown(child, preserve, nested[i]);
          return { text, sep: i === 0 ? "" : tight ? "\n" : "\n\n" };
        })
        .map(({ text, sep }) => sep + text)
        .join("");
      return indent(body || "", " ".repeat(width), marker);
    })
    .join(tight ? "\n" : "\n\n");
}

function tableMarkdown(node: JSONNode): string {
  const rows = (node.content ?? []).map((row) =>
    (row.content ?? []).map((cell) =>
      (cell.content ?? [])
        .map((block) =>
          block.type === "paragraph"
            ? inlineMarkdown(block.content, true)
            : blockMarkdown(block).replace(/\n/g, "<br>").replace(/\|/g, "\\|"),
        )
        .filter(Boolean)
        .join("<br>")
        .trim(),
    ),
  );
  if (!rows.length) return "";
  const width = Math.max(...rows.map((row) => row.length));
  const line = (cells: string[]) =>
    `| ${Array.from({ length: width }, (_, i) => cells[i] ?? "").join(" | ")} |`;
  const header = node.content?.[0]?.content ?? [];
  const rule = (i: number) => {
    const align = header[i]?.attrs?.align;
    if (align === "left") return ":---";
    if (align === "right") return "---:";
    if (align === "center") return ":---:";
    return "---";
  };
  return [
    line(rows[0]),
    `| ${Array.from({ length: width }, (_, i) => rule(i)).join(" | ")} |`,
    ...rows.slice(1).map(line),
  ].join("\n");
}

type Preserve = (node: JSONNode) => string | undefined;

const LIST_TYPES = new Set(["bulletList", "orderedList", "taskList"]);

function listKind(node: JSONNode | undefined): string | null {
  if (!node || !LIST_TYPES.has(node.type)) return null;
  return node.type === "orderedList" ? "ordered" : "bullet";
}

function blockMarkdown(
  node: JSONNode,
  preserve?: Preserve,
  alternate = false,
): string {
  switch (node.type) {
    case "paragraph":
      return inlineMarkdown(node.content);
    case "heading": {
      const level = Math.min(6, Math.max(1, Number(node.attrs?.level ?? 1)));
      const text = inlineMarkdown(node.content).replace(/\n/g, " ");
      return `${"#".repeat(level)} ${text.replace(/^\\(#)/, "$1")}`.trimEnd();
    }
    case "blockquote":
      return quote(blocksMarkdown(node.content ?? [], preserve));
    case "callout": {
      const kind = String(node.attrs?.kind ?? "note").toUpperCase();
      const fold =
        node.attrs?.fold === "+" || node.attrs?.fold === "-"
          ? node.attrs.fold
          : "";
      const title = node.attrs?.title ? ` ${String(node.attrs.title)}` : "";
      const body = blocksMarkdown(node.content ?? [], preserve);
      return quote(
        body
          ? `[!${kind}]${fold}${title}\n${body}`
          : `[!${kind}]${fold}${title}`,
      );
    }
    case "codeBlock": {
      const text = (node.content ?? []).map((n) => n.text ?? "").join("");
      const longest = Math.max(
        2,
        ...[...text.matchAll(/`{3,}/g)].map((m) => m[0].length),
      );
      const fence = "`".repeat(longest + 1);
      const lang = node.attrs?.language ? String(node.attrs.language) : "";
      return `${fence}${lang}\n${text}\n${fence}`;
    }
    case "horizontalRule":
      return "---";
    case "bulletList":
    case "orderedList":
    case "taskList":
      return listMarkdown(node, preserve, alternate);
    case "image":
      return imageMarkdown(node);
    case "table":
      return tableMarkdown(node);
    case "details": {
      const [summary, content] = node.content ?? [];
      const open = node.attrs?.open ? " open" : "";
      const body = blocksMarkdown(content?.content ?? [], preserve);
      return `<details${open}>\n<summary>${inlineMarkdown(summary?.content).replace(/\n/g, " ")}</summary>\n\n${body}${body ? "\n\n" : ""}</details>`;
    }
    case "blockMath":
      return `$$\n${String(node.attrs?.latex ?? "").trim()}\n$$`;
    case "rawBlock":
      return String(node.attrs?.source ?? "");
    default:
      return node.content ? blocksMarkdown(node.content, preserve) : "";
  }
}

function isEmptyParagraph(node: JSONNode): boolean {
  return node.type === "paragraph" && !(node.content ?? []).length;
}

/** Whether each block follows a list it would merge into. */
function alternation(nodes: JSONNode[]): boolean[] {
  const out: boolean[] = [];
  let previous: JSONNode | undefined;
  let previousAlt = false;
  for (const node of nodes) {
    const kind = listKind(node);
    const alt: boolean =
      kind !== null && kind === listKind(previous) ? !previousAlt : false;
    out.push(alt);
    previous = node;
    previousAlt = alt;
  }
  return out;
}

function blocksMarkdown(nodes: JSONNode[], preserve?: Preserve): string {
  const kept = nodes.filter((node) => !isEmptyParagraph(node));
  const alternate = alternation(kept);
  return kept
    .map((node, i) => blockMarkdown(node, preserve, alternate[i]))
    .filter((text) => text !== "")
    .join("\n\n");
}

export interface SerializeOptions {
  frontmatter?: string | null;
  /**
   * The original source of a top-level block whose content is unchanged,
   * written back as is (see ParsedPage.blocks).
   */
  preserve?: Preserve;
}

export function serializeMarkdown(
  doc: JSONNode,
  options: SerializeOptions = {},
): string {
  const parts: string[] = [];
  const nodes = (doc.content ?? []).filter((node) => !isEmptyParagraph(node));
  const alternate = alternation(nodes);
  nodes.forEach((node, i) => {
    // A preserved list keeps its own delimiter, so only a rewritten one
    // after another list has to pick the other.
    const kept = alternate[i] ? undefined : options.preserve?.(node);
    const text = kept ?? blockMarkdown(node, undefined, alternate[i]);
    if (text !== "") parts.push(text);
  });
  const body = parts.join("\n\n");
  const front =
    options.frontmatter !== undefined && options.frontmatter !== null
      ? `---\n${options.frontmatter.replace(/\n+$/, "")}\n---\n${body ? "\n" : ""}`
      : "";
  return `${front}${body}${body ? "\n" : ""}`;
}

// ---------------------------------------------------------------------------
// Frontmatter helpers (single-line scalar keys only; the rest is kept)

export function frontmatterValue(
  frontmatter: string | null,
  key: string,
): string | null {
  if (!frontmatter) return null;
  const match = new RegExp(`^${key}:[ \\t]*(.*)$`, "m").exec(frontmatter);
  if (!match) return null;
  const value = match[1].trim().replace(/^(["'])(.*)\1$/, "$2");
  return value || null;
}

export function setFrontmatterValue(
  frontmatter: string | null,
  key: string,
  value: string | null,
): string | null {
  const line =
    value === null
      ? null
      : `${key}: ${/[:#'"]|^\s|\s$/.test(value) ? JSON.stringify(value) : value}`;
  const pattern = new RegExp(`^${key}:.*$\\n?`, "m");
  let next = frontmatter ?? "";
  if (pattern.test(next))
    next =
      line === null
        ? next.replace(pattern, "")
        : next.replace(new RegExp(`^${key}:.*$`, "m"), line);
  else if (line !== null)
    next = next ? `${next.replace(/\n+$/, "")}\n${line}` : line;
  next = next.replace(/\n+$/, "");
  return next.trim() ? next : null;
}
