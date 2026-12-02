// Pasting formatted text into the Channels composer, as Slack keeps it:
// the clipboard's HTML as Slack markup. Bold, italic, strike, code, code
// blocks, links, lists and quotes carry over; everything else is its text.

/** The little of a DOM node the walk reads, so tests can build trees. */
export interface PasteNode {
  nodeType: number;
  nodeName: string;
  textContent: string | null;
  childNodes: ArrayLike<PasteNode>;
  getAttribute?: (name: string) => string | null;
}

const TEXT = 3;
const ELEMENT = 1;
const BLOCKS = new Set([
  "P",
  "DIV",
  "H1",
  "H2",
  "H3",
  "H4",
  "H5",
  "H6",
  "SECTION",
  "ARTICLE",
  "TR",
]);
const SKIP = new Set(["STYLE", "SCRIPT", "HEAD", "META", "TITLE"]);

/** Wrap with a mark, keeping the spaces outside it so Slack reads it. */
function wrap(inner: string, mark: string): string {
  const match = /^(\s*)([\s\S]*?)(\s*)$/.exec(inner);
  const [, lead = "", core = "", tail = ""] = match ?? [];
  return core ? `${lead}${mark}${core}${mark}${tail}` : inner;
}

function styleOf(node: PasteNode): string {
  return (node.getAttribute?.("style") ?? "").toLowerCase();
}

function children(node: PasteNode, inPre: boolean): string {
  return Array.from(node.childNodes, (child) => walk(child, inPre)).join("");
}

function listItems(node: PasteNode, ordered: boolean): string {
  let n = 0;
  const lines = Array.from(node.childNodes).flatMap((child) => {
    if (child.nodeName !== "LI") return [];
    n += 1;
    const body = children(child, false).trim().replace(/\n+/g, "\n   ");
    return [`${ordered ? `${n}.` : "•"} ${body}`];
  });
  return `\n${lines.join("\n")}\n`;
}

function walk(node: PasteNode, inPre: boolean): string {
  if (node.nodeType === TEXT) {
    const text = node.textContent ?? "";
    return inPre ? text : text.replace(/\s+/g, " ");
  }
  if (node.nodeType !== ELEMENT) return "";
  const name = node.nodeName.toUpperCase();
  if (SKIP.has(name)) return "";
  if (name === "BR") return "\n";
  if (name === "PRE")
    return `\n\`\`\`\n${(node.textContent ?? "").replace(/\n$/, "")}\n\`\`\`\n`;
  const inner = children(node, inPre);
  if (inPre) return inner;
  const style = styleOf(node);
  switch (name) {
    case "B":
    case "STRONG":
      // Google Docs wraps a whole paste in <b style="font-weight:normal">.
      return /font-weight:\s*(normal|400)/.test(style)
        ? inner
        : wrap(inner, "*");
    case "I":
    case "EM":
      return wrap(inner, "_");
    case "S":
    case "STRIKE":
    case "DEL":
      return wrap(inner, "~");
    case "CODE":
      return wrap(inner, "`");
    case "A": {
      const href = node.getAttribute?.("href") ?? "";
      if (!/^(https?:|mailto:)/i.test(href)) return inner;
      const label = inner.trim();
      return !label || label === href ? href : `<${href}|${label}>`;
    }
    case "UL":
      return listItems(node, false);
    case "OL":
      return listItems(node, true);
    case "BLOCKQUOTE":
      return `\n${inner
        .trim()
        .split("\n")
        .map((line) => `> ${line}`)
        .join("\n")}\n`;
    case "SPAN": {
      let out = inner;
      if (/font-weight:\s*(bold|[6-9]00)/.test(style)) out = wrap(out, "*");
      if (/font-style:\s*italic/.test(style)) out = wrap(out, "_");
      if (/text-decoration[^;]*line-through/.test(style)) out = wrap(out, "~");
      return out;
    }
  }
  return BLOCKS.has(name) ? `\n${inner}\n` : inner;
}

/** The pasted HTML's body as Slack markup, tidied. */
export function pasteMarkup(root: PasteNode): string {
  return walk(root, false)
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n[ \t]+(?=\S)/g, (m) => (/\n {3}/.test(m) ? m : "\n"))
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

/** Markup worth pasting instead of the plain text: it carries formatting
 *  the plain text does not. */
export function richPaste(markup: string, plain: string): string | null {
  const flat = (s: string) => s.replace(/\s+/g, " ").trim();
  return markup && flat(markup) !== flat(plain) ? markup : null;
}
