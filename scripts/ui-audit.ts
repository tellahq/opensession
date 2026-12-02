#!/usr/bin/env bun
/**
 * Counts the ways the web UI is built beside its own design system, and holds
 * each count under a budget.
 *
 *   bun scripts/ui-audit.ts                 # table, exits 1 over budget
 *   bun scripts/ui-audit.ts --files <id>    # where one signal lives
 *   bun scripts/ui-audit.ts --json
 *   bun scripts/ui-audit.ts --save          # write the current counts as the budget
 *                                           (measure HEAD in a detached worktree:
 *                                            the shared checkout is usually dirty)
 *
 * This is the guard `css-audit.ts` can no longer be. That one asks whether a
 * rule in legacy.css is still reachable, and legacy.css has been empty since
 * the Tailwind migration finished, so it reports 0 forever and cannot catch a
 * screen built with its own buttons and its own type sizes. Drift moved out of
 * the stylesheet and into the markup; this counts it there.
 *
 * Each signal names a primitive or a token that already exists, so a number
 * going up means a call site chose to re-invent one. The budgets are a ratchet,
 * not a target: they start at the counts measured when the audit landed and
 * only ever come down. Nothing here can be fixed by editing the budget file
 * upward — that is the point of checking it in.
 *
 * `src/frontend/ui/` is exempt from most signals by design: a primitive has to
 * render a raw `<button>`, own a pixel height, and import Base UI. That is
 * where those things are allowed to live, and the exemption is what makes the
 * count everywhere else meaningful.
 */
import { readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { join, relative } from "node:path";

const ROOT = join(import.meta.dir, "..");
const FRONTEND = join(ROOT, "packages/core/opensession-server/src/frontend");
const BUDGET_FILE = join(import.meta.dir, "ui-audit-budget.json");

/** Radii the scale actually names (styles/tailwind.css), in px before `--rf`. */
const RADIUS_SCALE = new Set([2, 4, 7, 12, 14, 16, 18, 22]);
/** Tint steps for a translucent hue (`bg-green/10`); see styles/tailwind.css. */
const TINT_SCALE = new Set([6, 10, 16, 22, 34, 40]);
/** Spacing steps (x4px) matching StyleX `space` in ui/tokens.stylex.ts. */
const SPACING_STEPS = new Set([
  0, 0.5, 1, 1.5, 2, 2.5, 3, 3.5, 4, 5, 6, 8, 10, 12,
]);

const TAILWIND_CSS = readFileSync(
  join(FRONTEND, "styles/tailwind.css"),
  "utf8",
);

/** Color names defined by `--color-*` in `styles/tailwind.css`. */
const THEME_COLOR_TOKENS = new Set(
  [...TAILWIND_CSS.matchAll(/--color-([a-z0-9-]+)\s*:/g)].map((m) => m[1]!),
);

/** Type-scale names defined by `--text-*` in `styles/tailwind.css`. */
const THEME_TEXT_TOKENS = new Set(
  [...TAILWIND_CSS.matchAll(/--text-([a-z0-9-]+)\s*:/g)]
    .map((m) => m[1]!)
    .filter((name) => !name.includes("--")),
);

/** CSS classes declared in `src/frontend/styles/**\/*.css` so hook classes are never flagged. */
const STYLESHEET_CLASSES = (() => {
  const out = new Set<string>();
  const walk = (dir: string) => {
    for (const entry of readdirSync(dir)) {
      const path = join(dir, entry);
      if (statSync(path).isDirectory()) {
        walk(path);
        continue;
      }
      if (!entry.endsWith(".css")) continue;
      const css = readFileSync(path, "utf8");
      for (const match of css.matchAll(
        /\.([a-z][a-z0-9-]*)(?=[\s.,:{[\]>+~)])/g,
      )) {
        out.add(match[1]!);
      }
      for (const match of css.matchAll(/@utility\s+([a-z][a-z0-9-]*)\b/g)) {
        out.add(match[1]!);
      }
    }
  };
  walk(join(FRONTEND, "styles"));
  return out;
})();

const STOCK_PALETTE_RE =
  /\b(?:bg|text|border|border-[trblxyse]|ring|divide|outline|fill|stroke|from|to|via|decoration|accent|caret|placeholder)-(?:slate|gray|zinc|neutral|stone|red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose)-(?:50|100|200|300|400|500|600|700|800|900|950)\b/g;

const STOCK_PALETTE_VALUE_RE =
  /^(?:slate|gray|zinc|neutral|stone|red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose)-(?:50|100|200|300|400|500|600|700|800|900|950)$/;

const COLOR_KEYWORDS = new Set([
  "transparent",
  "current",
  "inherit",
  "white",
  "black",
]);

const NON_COLOR_BG = new Set([
  ...COLOR_KEYWORDS,
  "none",
  "auto",
  "cover",
  "contain",
  "center",
  "top",
  "bottom",
  "left",
  "right",
  "repeat",
  "no-repeat",
  "repeat-x",
  "repeat-y",
  "repeat-round",
  "repeat-space",
  "fixed",
  "local",
  "scroll",
  "radial",
  "conic",
]);

const NON_COLOR_BORDER = new Set([
  ...COLOR_KEYWORDS,
  "0",
  "2",
  "4",
  "8",
  "x",
  "y",
  "t",
  "r",
  "b",
  "l",
  "s",
  "e",
  "solid",
  "dashed",
  "dotted",
  "double",
  "hidden",
  "none",
  "collapse",
  "separate",
  "box",
  "color",
  "width",
  "style",
  "radius",
  "top-width",
  "right-width",
  "bottom-width",
  "left-width",
  "top-color",
  "right-color",
  "bottom-color",
  "left-color",
  "top-style",
  "right-style",
  "bottom-style",
  "left-style",
]);

const NON_COLOR_BORDER_SIDE = new Set([...COLOR_KEYWORDS, "0", "2", "4", "8"]);

const NON_COLOR_TEXT = new Set([
  ...COLOR_KEYWORDS,
  ...THEME_TEXT_TOKENS,
  "left",
  "center",
  "right",
  "justify",
  "start",
  "end",
  "wrap",
  "nowrap",
  "balance",
  "pretty",
  "ellipsis",
  "clip",
  "align",
  "indent",
  "transform",
  "decoration",
  "overflow",
  "rendering",
  "size-adjust",
  "xs",
  "sm",
  "base",
  "lg",
  "xl",
  "2xl",
  "3xl",
  "4xl",
  "5xl",
  "6xl",
  "7xl",
  "8xl",
  "9xl",
]);

const NON_COLOR_RING = new Set([
  ...COLOR_KEYWORDS,
  "0",
  "1",
  "2",
  "4",
  "8",
  "inset",
]);

/** Strip JS/TS comments while preserving quoted string literals. */
function stripComments(source: string): string {
  let out = "";
  let i = 0;
  while (i < source.length) {
    const ch = source[i]!;
    if (ch === '"' || ch === "'" || ch === "`") {
      out += ch;
      i++;
      while (i < source.length) {
        if (source[i] === "\\" && i + 1 < source.length) {
          out += source[i]! + source[i + 1]!;
          i += 2;
          continue;
        }
        out += source[i]!;
        if (source[i] === ch) {
          i++;
          break;
        }
        i++;
      }
      continue;
    }
    if (ch === "/" && source[i + 1] === "/") {
      while (i < source.length && source[i] !== "\n") i++;
      continue;
    }
    if (ch === "/" && source[i + 1] === "*") {
      i += 2;
      while (i < source.length && !(source[i] === "*" && source[i + 1] === "/"))
        i++;
      i += 2;
      continue;
    }
    out += ch;
    i++;
  }
  return out;
}

/**
 * Find `bg-*`, `border-*`, `text-*`, and `ring-*` utilities in string literals
 * that reference a color/text token not defined in `styles/tailwind.css`.
 * Tailwind v4 silently drops unknown color utilities, so e.g. `border-border/80`
 * falls back to `currentColor` and `bg-canvas/50` renders nothing.
 */
export function findUnknownThemeTokens(source: string): string[] {
  const clean = stripComments(source);
  const found: string[] = [];
  for (const strMatch of clean.matchAll(/(["'`])((?:\\.|(?!\1)[^\\])*)\1/g)) {
    const literal = strMatch[2]!;
    if (/^[./]|https?:\/\//.test(literal)) continue;
    for (const rawTok of literal.split(/\s+/)) {
      // Strip up to three variant prefixes (hover:, dark:, group-hover/x:, [&>svg]:).
      let tok = rawTok.replace(/!$/, "");
      for (let step = 0; step < 3; step++) {
        const next = tok.replace(
          /^(?:[a-z0-9-]+(?:\/[a-z0-9-]+)?|\[[^\]]+\]):/i,
          "",
        );
        if (next === tok) break;
        tok = next;
      }
      if (
        !tok ||
        tok.startsWith("[") ||
        tok.startsWith("--") ||
        tok.includes(":")
      )
        continue;
      if (STYLESHEET_CLASSES.has(tok)) continue;

      const match = tok.match(
        /^(border-[trblxyse]|bg|border|text|ring)-([a-z0-9][a-z0-9-]*)(?:\/\d+)?$/,
      );
      if (!match) continue;
      const [, prefix, name] = match as [string, string, string];
      if (THEME_COLOR_TOKENS.has(name)) continue;
      // Stock Tailwind palette colors are counted under `stock-palette-color`.
      if (STOCK_PALETTE_VALUE_RE.test(name)) continue;

      if (
        prefix === "bg" &&
        (NON_COLOR_BG.has(name) ||
          name.startsWith("blend-") ||
          name.startsWith("size-") ||
          name.startsWith("position-") ||
          name.startsWith("clip-") ||
          name.startsWith("origin-") ||
          name.startsWith("gradient-") ||
          name.startsWith("linear-"))
      )
        continue;
      if (
        prefix === "border" &&
        (NON_COLOR_BORDER.has(name) ||
          /^\d+$/.test(name) ||
          name.startsWith("spacing-"))
      )
        continue;
      if (
        prefix.startsWith("border-") &&
        (NON_COLOR_BORDER_SIDE.has(name) || /^\d+$/.test(name))
      )
        continue;
      if (
        prefix === "text" &&
        (NON_COLOR_TEXT.has(name) ||
          name.startsWith("shadow-") ||
          name.startsWith("shimmer-"))
      )
        continue;
      if (
        prefix === "ring" &&
        (NON_COLOR_RING.has(name) ||
          /^\d+$/.test(name) ||
          name.startsWith("offset-"))
      )
        continue;

      found.push(tok);
    }
  }
  return found;
}

/** The balanced-paren body of every `<callee>(` call in `source`. */
function callBodies(source: string, callee: string): string[] {
  const out: string[] = [];
  let from = 0;
  for (;;) {
    const at = source.indexOf(`${callee}(`, from);
    if (at < 0) return out;
    let i = at + callee.length + 1;
    let depth = 1;
    let quote: string | null = null;
    while (i < source.length && depth > 0) {
      const ch = source[i]!;
      if (quote) {
        if (ch === "\\") i++;
        else if (ch === quote) quote = null;
      } else if (ch === '"' || ch === "'" || ch === "`") quote = ch;
      else if (ch === "(" || ch === "{" || ch === "[") depth++;
      else if (ch === ")" || ch === "}" || ch === "]") depth--;
      i++;
    }
    out.push(source.slice(at + callee.length + 1, i - 1));
    from = i;
  }
}

/** Properties whose value must come from a scale in ui/tokens.stylex.ts. */
const SCALED_PROPS =
  /\b(?:(?:min|max)?(?:Height|Width)|height|width|size|inset\w*|top|right|bottom|left|padding\w*|margin\w*|gap|rowGap|columnGap|borderRadius|border\w*Radius|fontSize|fontWeight|lineHeight)\s*:\s*(-?\d*\.?\d+)\b/g;
const RAW_LITERAL =
  /(["'`])(?:(?!\1)[^\\]|\\.)*?(?:\b\d*\.?\d+(?:px|rem|em|vh|vw|dvh|svh)\b|#[0-9a-fA-F]{3,8}\b|\b(?:rgba?|hsla?|oklch|lab|lch)\()(?:(?!\1)[^\\]|\\.)*\1/g;

/**
 * Raw lengths and colours inside `stylex.create`. StyleX code has no
 * arbitrary-value syntax to grep for, so this looks at the values: a number
 * on a sized property (other than 0) or a string carrying a unit or a colour.
 * Every one of them belongs in ui/tokens.stylex.ts as a named step.
 */
export function countStylexRawValues(source: string): number {
  let n = 0;
  for (const body of callBodies(stripComments(source), "stylex.create")) {
    for (const m of body.matchAll(SCALED_PROPS)) if (Number(m[1]) !== 0) n++;
    n += body.match(RAW_LITERAL)?.length ?? 0;
  }
  return n;
}

/**
 * Utilities a caller may still put on a `<Button>`: where it sits, and whether
 * it shows at a width, not how it looks. Everything else on a Button's className restyles the primitive
 * locally (a patched height, a recoloured label, a squared corner) and is
 * what `xstyle`'s type now refuses.
 */
const BUTTON_LAYOUT_UTILITY =
  /^-?(?:m[trblxyse]?-|ml-auto|mr-auto|mx-auto|flex-(?:1|auto|none|initial)$|shrink|grow|basis-|self-|justify-self-|justify-(?:start|end)$|order-|col-|row-|w-|min-w-|max-w-|hidden$|absolute$|relative$|sticky$|fixed$|static$|inset-|top-|right-|bottom-|left-|-?translate-[xy]-1\/2$|z-|group(?:\/|$)|peer(?:\/|$)|(?:phone:|desktop:|max-\[\d+px\]:)(?:hidden|inline-flex|flex)$|sr-only$|pointer-events-|cursor-|touch-|select-|animate-|transition|duration-|ease-|delay-)/;

/**
 * Where the tag's own `className=` starts, or -1. Only depth 0 counts: an
 * `icon={<IconChevronDown className="rotate-180" />}` styles the glyph, not
 * the Button, and must not be read as the Button's className.
 */
function ownClassNameAt(attrs: string): number {
  let depth = 0;
  let quote: string | null = null;
  for (let i = 0; i < attrs.length; i++) {
    const ch = attrs[i]!;
    if (quote) {
      if (ch === "\\") i++;
      else if (ch === quote) quote = null;
    } else if (ch === '"' || ch === "'" || ch === "`") quote = ch;
    else if (ch === "{") depth++;
    else if (ch === "}") depth--;
    else if (
      depth === 0 &&
      attrs.startsWith("className=", i) &&
      !/\w/.test(attrs[i - 1] ?? "")
    )
      return i;
  }
  return -1;
}

/**
 * A deliberate exception, written inside the Button's opening tag with its
 * reason: `// ui-audit-keep: the two halves of a split button share one
 * plate.` A marker with no reason does not count.
 */
const KEEP_MARKER = "__ui_audit_keep__";
const KEEP_COMMENT =
  /\/\/[ \t]*ui-audit-keep:[ \t]*\S[^\n]*|\/\*\s*ui-audit-keep:\s*[^\s*][\s\S]*?\*\//g;

const STRING_LITERAL = /(["'`])((?:\\.|(?!\1)[^\\])*)\1/g;
const STRING_CONSTANT =
  /^[ \t]*(?:export\s+)?const\s+([A-Za-z_]\w*)\s*(?::\s*string\s*)?=\s*((["'`])(?:\\.|(?!\3)[^\\])*\3(?:\s*\+\s*(?:(["'`])(?:\\.|(?!\4)[^\\])*\4|[A-Za-z_]\w*\b(?![.(\[])))*)\s*;/gm;
const CONSTANT_PART = /(["'`])((?:\\.|(?!\1)[^\\])*)\1|([A-Za-z_]\w*)/g;

/**
 * `const NAME = "…"` string constants in one file, joined across `+`, each
 * already resolved against the file's other constants. A class string kept
 * in a constant still restyles the Button it is passed to.
 */
export function stringConstants(source: string): Map<string, string> {
  const raw = new Map<string, string>();
  for (const m of stripComments(source).matchAll(STRING_CONSTANT)) {
    const parts = [...m[2]!.matchAll(CONSTANT_PART)].map((part) =>
      part[3] ? `\${${part[3]}}` : part[2]!,
    );
    raw.set(m[1]!, parts.join(""));
  }
  const out = new Map<string, string>();
  for (const name of raw.keys()) out.set(name, resolveConstant(name, raw)!);
  return out;
}

function resolveConstant(
  name: string,
  constants: ReadonlyMap<string, string>,
  depth = 0,
): string | undefined {
  const value = constants.get(name);
  if (value === undefined || depth > 4) return value;
  return value.replace(
    /\$\{\s*([A-Za-z_]\w*)\s*\}/g,
    (_, inner: string) => resolveConstant(inner, constants, depth + 1) ?? "",
  );
}

function countRestyleUtilities(classes: string): number {
  let n = 0;
  for (const raw of classes.split(/\s+/)) {
    if (!raw || raw.includes("${")) continue;
    const base = raw.replace(/^(?:[^:[\]]+:|\[[^\]]+\]:)+/, "");
    if (!/^-?[a-z[]/.test(base)) continue;
    if (BUTTON_LAYOUT_UTILITY.test(raw) || BUTTON_LAYOUT_UTILITY.test(base))
      continue;
    n++;
  }
  return n;
}

/**
 * Visual utilities passed to `<Button className=…>` outside ui/, written
 * inline or through a string constant: one from this file, or an exported
 * one from anywhere in the frontend (`shared`).
 */
type ButtonTag = {
  /** The opening tag without its closing `>`. */
  attrs: string;
  /** Index just past the opening tag's `>`. */
  end: number;
};

/** Every `<Button` opening tag in comment-stripped source. Each runs to the
 *  first `>` at brace depth 0, outside a string. */
function buttonTags(clean: string): ButtonTag[] {
  const out: ButtonTag[] = [];
  for (const tag of clean.matchAll(/<Button\b/g)) {
    let i = tag.index! + 7;
    let depth = 0;
    let quote: string | null = null;
    while (i < clean.length) {
      const ch = clean[i]!;
      if (quote) {
        if (ch === "\\") i++;
        else if (ch === quote) quote = null;
      } else if (ch === '"' || ch === "'" || ch === "`") quote = ch;
      else if (ch === "{") depth++;
      else if (ch === "}") depth--;
      else if (ch === ">" && depth === 0) {
        out.push({ attrs: clean.slice(tag.index!, i), end: i + 1 });
        break;
      }
      i++;
    }
  }
  return out;
}

export function countButtonRestyles(
  source: string,
  shared: ReadonlyMap<string, string> = new Map(),
): number {
  let n = 0;
  const constants = new Map([...shared, ...stringConstants(source)]);
  const clean = stripComments(source.replace(KEEP_COMMENT, ` ${KEEP_MARKER} `));
  for (const { attrs } of buttonTags(clean)) {
    if (attrs.includes(KEEP_MARKER)) continue;
    const at = ownClassNameAt(attrs);
    if (at < 0) continue;
    // Only the className attribute's own literals.
    let value = attrs.slice(at + "className=".length);
    if (value.startsWith("{")) {
      let d = 0;
      let j = 0;
      for (; j < value.length; j++) {
        if (value[j] === "{") d++;
        else if (value[j] === "}" && --d === 0) break;
      }
      value = value.slice(0, j + 1);
    } else value = value.slice(0, value.indexOf('"', 1) + 1);
    for (const lit of value.matchAll(STRING_LITERAL))
      n += countRestyleUtilities(lit[2]!);
    if (!value.startsWith("{")) continue;
    const code = value.replace(STRING_LITERAL, " ");
    for (const id of new Set(code.match(/\b[A-Za-z_]\w*\b/g) ?? [])) {
      const classes = resolveConstant(id, constants);
      if (classes !== undefined) n += countRestyleUtilities(classes);
    }
  }
  return n;
}

/** The tag with every `{…}` expression emptied, so only depth-0 attributes
 *  remain readable. Strings inside braces go with them. */
function topLevel(attrs: string): string {
  let out = "";
  let depth = 0;
  let quote: string | null = null;
  for (let i = 0; i < attrs.length; i++) {
    const ch = attrs[i]!;
    if (quote) {
      if (ch === "\\") i++;
      else if (ch === quote) quote = null;
      if (depth === 0) out += ch;
      continue;
    }
    if (ch === "{") {
      if (depth === 0) out += "{";
      depth++;
    } else if (ch === "}") {
      depth--;
      if (depth === 0) out += "}";
    } else if (depth === 0) {
      if (ch === '"' || ch === "'" || ch === "`") quote = ch;
      out += ch;
    } else if (ch === '"' || ch === "'" || ch === "`") quote = ch;
  }
  return out;
}

/**
 * A small Button (`size="sm"`) carrying both an icon and a label. At 26px the
 * 20px glyph crowds the 13px label: a labelled button with an icon is `md`
 * or larger, and `sm` is for text-only and icon-only buttons.
 */
export function countSmallIconLabelButtons(source: string): number {
  let n = 0;
  const clean = stripComments(source.replace(KEEP_COMMENT, ` ${KEEP_MARKER} `));
  for (const { attrs, end } of buttonTags(clean)) {
    if (attrs.includes(KEEP_MARKER) || /\/\s*$/.test(attrs)) continue;
    // The Button's own attributes only: an `icon={<Dot size="sm" />}` sizes
    // the glyph, not the Button.
    const own = topLevel(attrs);
    if (!/\bsize="sm"/.test(own) || !/\bicon=\{/.test(own)) continue;
    const close = clean.indexOf("</Button>", end);
    if (close > end && clean.slice(end, close).trim()) n++;
  }
  return n;
}

/**
 * A class string that reveals something on hover or focus-within of a group
 * (`group-hover:opacity-100`, `group-focus-within/row:visible`). An action
 * that waits for the pointer can't be found on touch or at a glance, so a
 * row's own action is always shown. A deliberate reveal (a tab's close, a
 * glyph that swaps for a chevron) carries a keep marker just above it.
 */
export function countHoverReveals(source: string): number {
  const marked = source.replace(KEEP_COMMENT, ` "${KEEP_MARKER}" `);
  const clean = stripComments(marked);
  const reveal =
    /(?:^|[\s:])group-(?:hover|focus-within)(?:\/[\w-]+)?:(?:opacity-100|visible)\b/;
  let n = 0;
  let lastEnd = 0;
  for (const match of clean.matchAll(STRING_LITERAL)) {
    const start = match.index ?? 0;
    const end = start + match[0].length;
    if (!reveal.test(match[2] ?? "")) continue;
    const before = clean.slice(Math.max(lastEnd, start - 400), start);
    lastEnd = end;
    if (before.includes(KEEP_MARKER)) continue;
    n++;
  }
  return n;
}

/**
 * Each `<Name …>` element in a source: its own attributes (walked to the
 * tag's closing `>` at brace depth 0, so an expression attribute holding
 * `=>` or an element does not end it early) and, unless it closes itself,
 * the text up to the first `</Name>`.
 */
function jsxElements(
  source: string,
  name: string,
): { attrs: string; children: string | null }[] {
  const code = stripComments(source);
  const out: { attrs: string; children: string | null }[] = [];
  for (const m of code.matchAll(new RegExp(`<${name}(?![\\w.])`, "g"))) {
    let depth = 0;
    let quote = "";
    let attrs = "";
    let i = m.index! + m[0].length;
    for (; i < code.length; i++) {
      const ch = code[i]!;
      if (quote) {
        if (ch === quote) quote = "";
      } else if (depth === 0 && (ch === '"' || ch === "'")) quote = ch;
      else if (ch === "{") depth++;
      else if (ch === "}") depth--;
      else if (depth === 0 && ch === ">") break;
      if (depth === 0 && !quote) attrs += ch;
    }
    if (attrs.trimEnd().endsWith("/")) {
      out.push({ attrs, children: null });
      continue;
    }
    const close = code.indexOf(`</${name}>`, i);
    out.push({
      attrs,
      children: close < 0 ? "" : code.slice(i + 1, close),
    });
  }
  return out;
}

const STATE_PRIMITIVES = ["EmptyState", "LoadingState", "ListSkeleton"];

/**
 * An async state (`EmptyState`, `LoadingState`, `ListSkeleton`) given its own
 * className. Its `placement` decides the frame (air, centring, surface), so a
 * padding or margin patched on at the call site is the same state resting at
 * a different height on every page: the "too high", "not centred" and "cut
 * off" reports all come from here.
 */
export function countStateRestyles(source: string): number {
  let n = 0;
  for (const name of STATE_PRIMITIVES)
    for (const { attrs } of jsxElements(source, name))
      if (/\sclassName=/.test(attrs)) n++;
  return n;
}

/**
 * A `LoadingState` standing in for content that is on its way: no label, or
 * a label that starts with "Loading". When the shape of what is coming is
 * known, a skeleton in that shape says what is arriving and lands it without
 * moving the page; the mark is for work in progress (Checking…, Preparing…).
 */
/** A chart drawn outside the kit: Recharts imported directly, or the
 *  kit's scale and bar helpers used to hand-roll one. */
export function countChartsOutsideKit(source: string): number {
  const code = stripComments(source);
  return (
    occurrences(code, /from\s+["']recharts["']/g) +
    occurrences(code, /\b(?:niceTicks|niceRange|roundedBar|planStack)\(/g)
  );
}

export function countContentLoadingMarks(source: string): number {
  let n = 0;
  for (const { children } of jsxElements(source, "LoadingState"))
    if (children === null || /^\s*(?:\{\s*[`"'])?Loading\b/.test(children)) n++;
  return n;
}

type Signal = {
  id: string;
  /** One line, printed beside the count: what to reach for instead. */
  instead: string;
  /** Paths (relative to src/frontend) whose prefix is exempt. */
  /** Path prefixes under the frontend, or patterns, the signal skips. */
  exempt?: (string | RegExp)[];
  /** `constants`: the frontend's exported string constants, by name. */
  count(source: string, constants: ReadonlyMap<string, string>): number;
};

const occurrences = (source: string, pattern: RegExp) =>
  source.match(pattern)?.length ?? 0;

const SIGNALS: Signal[] = [
  {
    id: "raw-button",
    instead:
      "ui/button.tsx — carries the focus ring, press, and disabled states",
    exempt: ["ui/"],
    count: (source) => occurrences(source, /<button[\s>]/g),
  },
  {
    id: "raw-form-control",
    instead: "ui/input.tsx — Input, Textarea, Select, Field",
    exempt: ["ui/"],
    count: (source) => occurrences(source, /<(input|textarea|select)[\s>]/g),
  },
  {
    id: "arbitrary-text-size",
    instead:
      "the semantic type scale — text-meta, text-label, text-body, text-item-title",
    exempt: ["styles/"],
    count: (source) => occurrences(source, /\btext-\[[0-9.]+px\]/g),
  },
  {
    id: "off-scale-motion",
    instead:
      "the motion scale: duration-micro/standard/long, ease-standard, scale-press/press-plate/grow, a named animate-* (styles/tailwind.css)",
    exempt: ["styles/"],
    count: (source) => {
      const code = stripComments(source);
      return (
        occurrences(
          code,
          /(?<![\w-])(?:duration|ease|animate|delay)-\[[^\]]+\]/g,
        ) +
        occurrences(code, /(?<![\w-])-?scale-\[[^\]]+\]/g) +
        occurrences(code, /(?<![\w-])(?:duration|delay)-\d+(?![\w.])/g)
      );
    },
  },
  {
    id: "off-scale-tint",
    instead:
      "a hue's tint step, bg-<hue>/6, /10 (soft), /16, /22 (edge), /34 (strong) or /40 (a tinted line); a tone chip, bg-tone-<hue> and bg-tone-hover; or a named theme color (styles/tailwind.css)",
    exempt: ["styles/"],
    count: (source) => {
      const code = stripComments(source);
      let n = occurrences(
        code,
        /(?<![\w-])(?:bg|text|border(?:-[trblxyse])?|ring|outline|fill|stroke|decoration|divide|caret|from|to|via|placeholder)-\[(?:color:)?color-mix\(/g,
      );
      // A translucent wash or line of a hue off its tint steps. Text alpha
      // (`text-fg/85`) is ink, not a tint, and is not counted.
      for (const match of code.matchAll(
        /(?<![\w-])(?:bg|border(?:-[trblxyse])?|ring|outline|divide|from|to|via)-(?:green|red|yellow|blue|purple|accent|accent-ink|yellow-tint|current|link|\[color:var\(--[\w-]+\)\])\/(\d+)(?![\w.])/g,
      ))
        if (!TINT_SCALE.has(Number(match[1]))) n++;
      return n;
    },
  },
  {
    id: "arbitrary-size",
    instead:
      "a spacing step (size-8, w-60), a control height, or a named measure: max-w-page-narrow/page/page-wide/settings/card, size-dot-inline, size-hit-target (styles/tailwind.css)",
    exempt: ["styles/"],
    count: (source) =>
      occurrences(
        stripComments(source),
        /(?<![\w-])(?:size|w|h|min-w|max-w|min-h|max-h)-\[[0-9.]+(?:px|rem|em)\]/g,
      ),
  },
  {
    id: "off-scale-spacing",
    instead:
      "the spacing scale, StyleX `space`: 0, 0.5, 1, 1.5, 2, 2.5, 3, 3.5, 4, 5, 6, 8, 10, 12 (0 to 48px), or `px` for a hairline",
    exempt: ["styles/"],
    count: (source) => {
      const code = stripComments(source);
      const property =
        "(?:p[xytrblse]?|m[xytrblse]?|gap(?:-[xy])?|space-[xy]|inset(?:-[xy])?|top|right|bottom|left|start|end|scroll-[pm][xytrblse]?)";
      let n = occurrences(
        code,
        new RegExp(`(?<![\\w\\[-])-?${property}-\\[-?[0-9.]+px\\]`, "g"),
      );
      for (const match of code.matchAll(
        new RegExp(
          `(?<![\\w\\[-])-?${property}-(\\d+(?:\\.\\d+)?)(?![\\w.\\[/-])`,
          "g",
        ),
      ))
        if (!SPACING_STEPS.has(Number(match[1]))) n++;
      return n;
    },
  },
  {
    id: "arbitrary-shadow",
    instead:
      "an elevation tier (smooth-shadow-*), or a named shadow from styles/tailwind.css (shadow-halo-*, shadow-glow-blue, shadow-avatar, shadow-composer, shadow-header-control)",
    exempt: ["styles/"],
    count: (source) =>
      occurrences(
        stripComments(source),
        /(?<![\w-])(?:drop-|inset-)?shadow-\[[^\]]+\]/g,
      ),
  },
  {
    id: "solid-hover",
    instead:
      "the hover wash, hover:bg-hover / bg-pressed (color.hover / color.pressed): translucent ink that reads at one strength on any surface, where a solid surface vanishes on its twin and inverts in the other theme",
    exempt: ["styles/"],
    count: (source) =>
      occurrences(
        stripComments(source),
        /(?<![\w-])(?:hover|active|data-\[highlighted\]|aria-selected|data-\[selected\]):bg-(?:raised|panel|surface|bg|sidebar|popup|page)\b/g,
      ),
  },
  {
    id: "hand-rolled-error",
    instead:
      '<InlineAlert appearance="plain">: the error line under a control, led by the warning glyph and announced through role="alert", where a bare red paragraph is neither',
    exempt: ["styles/", "ui/"],
    count: (source) =>
      occurrences(
        stripComments(source),
        /<(?:p|div)\s+className="[^"]*\btext-red\b[^"]*"\s*>\s*(?:\{[\w.?]*(?:[eE]rror|Detail)\}|Couldn)/g,
      ),
  },
  {
    id: "hand-rolled-menu-label",
    instead:
      "<MenuLabel> (ui/menu): a row's words grow into its free width and truncate, one rule for every menu, where a bare grow span wraps or not depending on who wrote it",
    exempt: ["styles/", "ui/"],
    count: (source) =>
      occurrences(
        stripComments(source),
        /<span className="grow(?: truncate| whitespace-nowrap)?">/g,
      ),
  },
  {
    id: "accent-focus-edge",
    instead:
      "leave focus to the field (ui/input, field-styles): a field is a filled well that deepens while you type, with no outline and no accent edge or ring",
    exempt: ["styles/"],
    count: (source) => {
      const code = stripComments(source);
      return (
        occurrences(
          code,
          /(?<![\w-])(?:focus|focus-within):(?:border|ring|outline)-(?:accent|blue)(?![\w-])/g,
        ) + occurrences(code, /":focus(?:-within)?":\s*color\.accent\b/g)
      );
    },
  },
  {
    id: "hand-rolled-dot",
    instead:
      "StatusDot or PulseDot (ui/status), or a tone added there: a state dot drawn by hand picks its own size, colour and ring, so the same state reads differently from list to list",
    exempt: ["styles/", "ui/"],
    count: (source) => {
      let n = 0;
      for (const lit of stripComments(source).matchAll(STRING_LITERAL)) {
        const classes = lit[2]!;
        if (
          /(?<![\w-])rounded-full(?![\w-])/.test(classes) &&
          /(?<![\w-])(?:size-(?:1\.5|2|2\.5)|h-(?:1\.5|2) w-(?:1\.5|2)|w-(?:1\.5|2) h-(?:1\.5|2))(?![\w.-])/.test(
            classes,
          )
        )
          n++;
      }
      return n;
    },
  },
  {
    id: "hand-styled-trigger",
    instead:
      "render the trigger as the control it is: render={<Button …/>} for a button, a ListRow or a settings row primitive for a row, so its height, corner, ink and open wash come from the primitive",
    exempt: ["styles/", "ui/"],
    count: (source) => {
      // The trigger's own attributes only: an expression attribute can hold
      // `=>` or a whole element (`render={<Button className=… />}`), so walk
      // to the tag's closing `>` at brace depth 0 instead of the first `>`.
      const code = stripComments(source);
      const open =
        /<(?:Menu|Popover|ContextMenu|PreviewCard|HoverCard|Select|Tooltip)\.Trigger\b/g;
      let n = 0;
      for (const m of code.matchAll(open)) {
        let depth = 0;
        let quote = "";
        let own = "";
        for (let i = m.index! + m[0].length; i < code.length; i++) {
          const ch = code[i]!;
          if (quote) {
            if (ch === quote) quote = "";
          } else if (depth === 0 && (ch === '"' || ch === "'")) quote = ch;
          else if (ch === "{") depth++;
          else if (ch === "}") depth--;
          else if (depth === 0 && ch === ">") break;
          if (depth === 0 && !quote) own += ch;
        }
        if (/\sclassName=/.test(own)) n++;
      }
      return n;
    },
  },
  {
    id: "off-scale-z",
    instead:
      "a named stacking layer, z-<name> or layer.<name> (base-theme.css --layer-*), or a small integer (-z-1 to z-9) for order inside a component",
    exempt: ["styles/", "ui/tokens.stylex.ts"],
    count: (source) =>
      occurrences(source, /(?<![\w-])-?z-\[[^\]]+\]/g) +
      occurrences(source, /(?<![\w-])-?z-\d{2,}(?![\w.])/g) +
      occurrences(source, /\bz-?index:\s*["']?-?\d{2,}/gi),
  },
  {
    id: "arbitrary-leading",
    instead:
      "the line-height and tracking scales: leading-none/title/tight/snug/body/relaxed, a spacing step for a line box that fills its control (leading-6.5), tracking-tight/title/wide",
    exempt: ["styles/"],
    count: (source) =>
      occurrences(
        source,
        /\b(?:leading|tracking)-\[-?[0-9.]+(?:px|em|rem)?\]/g,
      ),
  },
  {
    id: "off-scale-radius",
    // rounded-capsule is the squircle-preserving pill, and rounded-full is
    // the opt-out (see src/frontend/AGENTS.md).
    instead:
      "the radius scale: rounded-xs/sm/md/lg/xl/2xl, rounded-control/popup/capsule/composer/sheet, and the new layout's round rounded-tab/pane",
    exempt: ["styles/"],
    count: (source) => {
      let n = 0;
      for (const match of source.matchAll(
        /\brounded-(?:\w+-)?\[calc\((\d+)px\s*\*\s*var\(--rf\)\)\]/g,
      ))
        if (!RADIUS_SCALE.has(Number(match[1]))) n++;
      // A raw length: unscaled, so it renders at a different size from the
      // squircled steps around it.
      n += occurrences(
        stripComments(source),
        /\brounded-(?:[trblse]{1,2}-)?\[[0-9.]+(?:px|rem|em|%)\]/g,
      );
      // Retired aliases: bare `rounded` (xs), `rounded-row` (control),
      // `rounded-panel` (lg), and the steps past 2xl.
      n += occurrences(
        stripComments(source),
        /(?<=["'`\s:])rounded(?:-(?:[trblse]{1,2}-)?(?:row|panel|section|3xl|4xl))?(?=["'`\s])/g,
      );
      return n;
    },
  },
  {
    id: "patched-control-height",
    // 20-64px is the control band: a hand-written height there is a button,
    // a row, or a field that stepped off the size scale. Taller boxes are
    // panels and media, which legitimately carry their own measurements.
    instead: "the Button size scale, or a row height token",
    exempt: ["ui/"],
    count: (source) => {
      let n = 0;
      for (const match of source.matchAll(/\b(?:min-)?h-\[(\d+)px\]/g)) {
        const px = Number(match[1]);
        if (px >= 20 && px <= 64) n++;
      }
      return n;
    },
  },
  {
    id: "adhoc-overlay",
    instead: "ui/modal.tsx or ui/sheet.tsx — focus trap, escape, scroll lock",
    exempt: ["ui/"],
    count: (source) => occurrences(source, /fixed inset-0/g),
  },
  {
    id: "raw-base-ui",
    instead: "wrap it in a ui/ primitive first, then use that",
    exempt: ["ui/"],
    count: (source) => occurrences(source, /from "@base-ui/g),
  },
  {
    id: "unknown-theme-token",
    instead:
      "semantic tokens defined in styles/tailwind.css (bg-panel, border-line, border-divider, text-fg, text-dim, text-dialog-title)",
    exempt: ["styles/"],
    count: (source) => findUnknownThemeTokens(source).length,
  },
  {
    id: "stock-palette-color",
    instead:
      "semantic tokens from styles/tailwind.css — never stock Tailwind palette colors (slate/gray/zinc/blue-500)",
    exempt: ["styles/"],
    count: (source) => occurrences(stripComments(source), STOCK_PALETTE_RE),
  },
  {
    id: "stock-shadow",
    instead:
      "smooth-shadow-xs/sm/md/lg or smooth-shadow-ring-sm/md/lg from styles/smooth-shadow.css",
    exempt: ["styles/"],
    count: (source) =>
      occurrences(
        stripComments(source),
        /(?<!smooth-)\bshadow-(?:2xs|xs|sm|md|lg|xl|2xl)\b/g,
      ),
  },
  {
    id: "stylex-raw-value",
    instead:
      "a named step from ui/tokens.stylex.ts (space, controlHeight, radius, text, color)",
    // Token files: ui/tokens.stylex.ts for the shared scales, and an area's
    // own `lib/<area>.stylex.ts` for geometry only that area measures.
    exempt: [/\.stylex\.ts$/],
    count: countStylexRawValues,
  },
  {
    id: "button-restyle",
    instead:
      "Button's variant and size, xstyle for placement, or a new variant in ui/button.tsx",
    exempt: ["ui/"],
    count: countButtonRestyles,
  },
  {
    id: "sm-icon-label",
    instead:
      'size="md" for a Button with an icon and a label; sm is for text-only and icon-only',
    exempt: ["ui/"],
    count: countSmallIconLabelButtons,
  },
  {
    id: "hover-reveal",
    instead:
      "show the action always; keep a deliberate reveal with // ui-audit-keep: <reason>",
    exempt: ["ui/"],
    count: countHoverReveals,
  },
  {
    id: "button-skin",
    instead: "a Button variant in ui/button.tsx; `skin` is for ui/ primitives",
    exempt: ["ui/"],
    count: (source) => occurrences(stripComments(source), /\bskin=\{/g),
  },
  {
    id: "state-restyle",
    instead:
      "the state's placement (block, card, row, page, popup) from ui/state.tsx; a frame it lacks is a new placement there, not a className",
    exempt: ["ui/", "components/DesignSystemGallery.tsx"],
    count: countStateRestyles,
  },
  {
    id: "content-loading-mark",
    instead:
      "a skeleton in the content's shape (ListSkeleton, Skeleton, TranscriptSkeleton in ui/state.tsx); LoadingState is for work in progress, labelled Checking…, Preparing…",
    exempt: ["ui/", "components/DesignSystemGallery.tsx"],
    count: countContentLoadingMarks,
  },
  {
    id: "chart-outside-kit",
    instead:
      "a chart from components/viz (LineChart, MovementChart, BarChart in ChartCard); a new kind of chart is a new component there, on Recharts",
    exempt: ["components/viz/", "lib/viz.ts"],
    count: countChartsOutsideKit,
  },
  {
    id: "raw-hex-color",
    instead: "semantic color tokens from styles/tailwind.css",
    exempt: ["styles/"],
    count: (source) =>
      occurrences(
        stripComments(source),
        /\b(?:bg|text|border|ring)-\[#[0-9a-fA-F]{3,8}\]/g,
      ),
  },
];

function sourceFiles(dir: string, out: string[] = []): string[] {
  for (const entry of readdirSync(dir)) {
    const path = join(dir, entry);
    if (statSync(path).isDirectory()) {
      sourceFiles(path, out);
      continue;
    }
    if (!/\.tsx?$/.test(entry)) continue;
    // Test files render throwaway markup to assert against; counting it
    // would make deleting a test look like design-system progress.
    if (/\.test\.tsx?$/.test(entry)) continue;
    out.push(path);
  }
  return out;
}

const files = sourceFiles(FRONTEND).sort();
const counts = new Map<string, number>();
const perFile = new Map<string, Map<string, number>>();
const sources = new Map(
  files.map((path) => [path, readFileSync(path, "utf8")]),
);

// Exported class-string constants, by name. A name exported with two
// different values is ambiguous and left out rather than guessed.
const exported = new Map<string, string>();
const ambiguous = new Set<string>();
for (const source of sources.values()) {
  for (const [name, value] of stringConstants(source)) {
    if (!new RegExp(`export\\s+const\\s+${name}\\b`).test(source)) continue;
    if (exported.has(name) && exported.get(name) !== value) ambiguous.add(name);
    exported.set(name, value);
  }
}
for (const name of ambiguous) exported.delete(name);

for (const [path, source] of sources) {
  const rel = relative(FRONTEND, path);
  for (const signal of SIGNALS) {
    if (
      signal.exempt?.some((rule) =>
        typeof rule === "string" ? rel.startsWith(rule) : rule.test(rel),
      )
    )
      continue;
    const n = signal.count(source, exported);
    if (!n) continue;
    counts.set(signal.id, (counts.get(signal.id) ?? 0) + n);
    if (!perFile.has(signal.id)) perFile.set(signal.id, new Map());
    perFile.get(signal.id)!.set(rel, n);
  }
}

const argv = process.argv.slice(2);
const flag = (name: string) => {
  const index = argv.indexOf(`--${name}`);
  return index >= 0 ? (argv[index + 1] ?? "") : undefined;
};

export type UiAuditResult = { id: string; count: number; budget: number }[];

/** Read by the budget test as well as the CLI. */
export function auditCounts(): UiAuditResult {
  const budgets = JSON.parse(readFileSync(BUDGET_FILE, "utf8")) as Record<
    string,
    number
  >;
  return SIGNALS.map((signal) => ({
    id: signal.id,
    count: counts.get(signal.id) ?? 0,
    budget: budgets[signal.id] ?? 0,
  }));
}

if (import.meta.main) {
  if (argv.includes("--save")) {
    // A ratchet saved from a dirty tree is not a ratchet. This repo runs
    // itself out of one shared checkout, so `src/frontend` routinely holds
    // another session's half-finished work — including its DELETIONS. Saving
    // then records a number the committed tree never had, and the guard goes
    // red on main the moment that session commits something else. Measure
    // what is committed: `git worktree add --detach /tmp/wt HEAD` and run the
    // audit there, or pass --force if the dirt is genuinely yours.
    const dirty = Bun.spawnSync(
      ["git", "status", "--porcelain", "--", relative(ROOT, FRONTEND)],
      { cwd: ROOT },
    )
      .stdout.toString()
      .trim();
    if (dirty && !argv.includes("--force")) {
      console.error(
        `Refusing to save: ${dirty.split("\n").length} uncommitted file(s) under ${relative(ROOT, FRONTEND)}.`,
      );
      console.error("Measure HEAD in a detached worktree, or pass --force.");
      process.exit(2);
    }
    const saved = Object.fromEntries(
      SIGNALS.map((s) => [s.id, counts.get(s.id) ?? 0]),
    );
    writeFileSync(BUDGET_FILE, `${JSON.stringify(saved, null, "\t")}\n`);
    console.log(`Wrote ${relative(ROOT, BUDGET_FILE)}`);
    process.exit(0);
  }

  const only = flag("files");
  if (only !== undefined) {
    const rows = [...(perFile.get(only) ?? new Map())].sort(
      (a, b) => b[1] - a[1],
    );
    if (!rows.length) {
      console.error(
        `No occurrences of "${only}". Signals: ${SIGNALS.map((s) => s.id).join(", ")}`,
      );
      process.exit(2);
    }
    for (const [file, n] of rows)
      console.log(`${String(n).padStart(4)}  ${file}`);
    process.exit(0);
  }

  const results = auditCounts();
  if (argv.includes("--json")) {
    console.log(JSON.stringify(results, null, 2));
    process.exit(results.some((r) => r.count > r.budget) ? 1 : 0);
  }

  const width = Math.max(...SIGNALS.map((s) => s.id.length));
  console.log(`${"signal".padEnd(width)}  count  budget`);
  for (const { id, count, budget } of results) {
    const over = count > budget;
    const under = count < budget;
    const mark = over ? "  OVER" : under ? `  -${budget - count}` : "";
    console.log(
      `${id.padEnd(width)}  ${String(count).padStart(5)}  ${String(budget).padStart(6)}${mark}`,
    );
  }
  const over = results.filter((r) => r.count > r.budget);
  if (over.length) {
    console.log("");
    for (const { id, count, budget } of over) {
      const signal = SIGNALS.find((s) => s.id === id)!;
      console.log(`${id}: ${count} exceeds the budget of ${budget}.`);
      console.log(`  Use ${signal.instead}`);
      console.log(`  Offenders: bun scripts/ui-audit.ts --files ${id}`);
    }
    process.exit(1);
  }
  if (results.some((r) => r.count < r.budget))
    console.log("\nUnder budget. Run --save to ratchet it down.");
}
