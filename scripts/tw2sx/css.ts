/**
 * A small parser for the nested CSS Tailwind v4 emits: rules, at-rules and
 * declarations, with `&` nesting. Enough for compiler output, not for
 * arbitrary stylesheets.
 */
export type Decl = { kind: "decl"; prop: string; value: string };
export type Block = { kind: "block"; prelude: string; children: Node[] };
export type Node = Decl | Block;

export function parseCss(css: string): Node[] {
  let i = 0;
  const n = css.length;

  function skipSpaceAndComments() {
    for (;;) {
      while (i < n && /\s/.test(css[i]!)) i++;
      if (css.startsWith("/*", i)) {
        const end = css.indexOf("*/", i + 2);
        i = end < 0 ? n : end + 2;
        continue;
      }
      return;
    }
  }

  /** Read until one of `stops` at depth 0 (outside quotes and parens). */
  function readUntil(stops: string): string {
    let depth = 0;
    let quote: string | null = null;
    const start = i;
    while (i < n) {
      const ch = css[i]!;
      if (quote) {
        if (ch === "\\") i++;
        else if (ch === quote) quote = null;
      } else if (ch === '"' || ch === "'") quote = ch;
      else if (ch === "(" || ch === "[") depth++;
      else if (ch === ")" || ch === "]") depth--;
      else if (depth === 0 && stops.includes(ch)) break;
      i++;
    }
    return css.slice(start, i);
  }

  function parseBlockBody(): Node[] {
    const nodes: Node[] = [];
    for (;;) {
      skipSpaceAndComments();
      if (i >= n || css[i] === "}") return nodes;
      const text = readUntil("{;}");
      const ch = css[i];
      if (ch === "{") {
        i++;
        const children = parseBlockBody();
        i++; // }
        nodes.push({ kind: "block", prelude: text.trim(), children });
      } else {
        if (ch === ";") i++;
        const t = text.trim();
        if (!t) continue;
        const colon = t.indexOf(":");
        if (t.startsWith("@") || colon < 0) {
          // `@layer properties;` and friends: no body.
          nodes.push({ kind: "block", prelude: t, children: [] });
        } else {
          nodes.push({
            kind: "decl",
            prop: t.slice(0, colon).trim(),
            value: t.slice(colon + 1).trim(),
          });
        }
      }
    }
  }

  return parseBlockBody();
}
