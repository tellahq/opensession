/**
 * Translate a Tailwind class string into a StyleX style object, with every
 * value spelled as a design token where one exists. Whatever does not map
 * cleanly (a raw length, a descendant selector, a group variant) is returned
 * as a note for the person porting it, never silently dropped.
 */
import { parseCss, type Block, type Node } from "./css";
import { tailwind, unescapeClass } from "./tailwind";
import { loadTokens, normalizeValue, type TokenIndex } from "./tokens";

export type Note = { candidate: string; message: string };

type Leaf = {
  code: string;
  raw: boolean;
  candidate?: string;
  prop?: string;
  value?: string;
};
type Tree = { default?: Leaf | null; conds: Map<string, Tree> };
type Style = {
  props: Map<string, Tree>;
  pseudoElements: Map<string, Style>;
};

export type Conversion = {
  /** The style object as source, e.g. `{ padding: space.s16 }`. */
  code: string;
  /** Token groups the code references. */
  groups: Set<string>;
  notes: Note[];
  /** Class names Tailwind does not know: hooks, markers, or typos. */
  plain: string[];
  /** Whether any value is still a raw literal the audit will count. */
  hasRaw: boolean;
};

const MEDIA_NAMES: Record<string, string> = {
  "@media (max-width: 720px)": "media.phone",
  "@media (min-width: 721px)": "media.desktop",
  "@media (hover: hover)": "media.hover",
  "@media (hover: none)": "media.touch",
  "@media (forced-colors: active)": "media.forcedColors",
  "@media (width < 560px)": "media.narrow",
  "@media (width < 40rem)": "media.small",
  "@media (prefers-reduced-motion: reduce)": "media.reducedMotion",
};

const COLOR_MIX_SUPPORTS =
  /^@supports \(color: ?color-mix\(in lab, ?red, ?red\)\)$/;

let tokens: TokenIndex | null = null;

/** Every top-level rule the compiler has emitted, by the candidate owning it. */
const ruleIndex = new Map<string, { pos: number; blocks: Block[] }>();
const invalid = new Set<string>();
/** Theme variables Tailwind emitted (`--text-sm--line-height`), and the
 *  initial values of its `--tw-*` properties. */
const themeVars = new Map<string, string>();
const initial = new Map<string, string>();

function collectGlobals(nodes: Node[], inTheme = false) {
  for (const node of nodes) {
    if (node.kind !== "block") continue;
    if (node.prelude.startsWith("@property ")) {
      const name = node.prelude.slice("@property ".length).trim();
      const init = node.children.find(
        (c) => c.kind === "decl" && c.prop === "initial-value",
      );
      initial.set(name, init?.kind === "decl" ? init.value : "");
    } else if (node.prelude === "@layer theme") {
      collectGlobals(node.children, true);
    } else if (inTheme) {
      for (const c of node.children)
        if (c.kind === "decl" && c.prop.startsWith("--"))
          themeVars.set(c.prop, c.value);
    }
  }
}

/**
 * Compile any candidates not seen yet. The compiler is incremental (each
 * build returns every rule so far), so one build re-indexes everything.
 */
export async function ensure(candidates: Iterable<string>) {
  const missing = [...candidates].filter(
    (c) => !ruleIndex.has(c) && !invalid.has(c),
  );
  if (!missing.length) return;
  const nodes = parseCss((await tailwind()).build(missing));
  collectGlobals(nodes);
  ruleIndex.clear();
  nodes.forEach((node, pos) => {
    if (node.kind !== "block" || !node.prelude.startsWith(".")) return;
    const owner = unescapeClass(node.prelude.slice(1));
    const entry = ruleIndex.get(owner) ?? { pos, blocks: [] };
    entry.blocks.push(node);
    ruleIndex.set(owner, entry);
  });
  for (const c of missing) if (!ruleIndex.has(c)) invalid.add(c);
}

/**
 * Utilities that already exist as a shared StyleX style: compose that style
 * rather than copying its declarations.
 */
const SHARED_STYLES: Record<string, string> = {
  "focus-ring": "focusStyles.ring (ui/focus-styles)",
  "focus-ring-inset": "focusStyles.ringInset (ui/focus-styles)",
};

/** Custom properties a utility sets only for its own declarations to read. */
const LOCAL_VARS = new Set(["--smooth-shadow-color"]);

function camel(prop: string): string {
  if (prop.startsWith("--")) return prop;
  if (prop.startsWith("-webkit-"))
    return (
      "Webkit" +
      camel(prop.slice("-webkit-".length)).replace(/^./, (c) => c.toUpperCase())
    );
  return prop.replace(/-([a-z])/g, (_, c: string) => c.toUpperCase());
}

/** Evaluate Tailwind's `calc(4px * n)` spacing arithmetic to plain px. */
function evalCalc(value: string): string {
  let prev: string;
  let v = value;
  do {
    prev = v;
    v = v.replace(
      /calc\((-?[\d.]+)px ?\* ?(-?[\d.]+)\)/g,
      (_, a: string, b: string) => `${round(Number(a) * Number(b))}px`,
    );
    v = v.replace(
      /calc\((-?[\d.]+)px ?\* ?-1\)/g,
      (_, a: string) => `${round(-Number(a))}px`,
    );
    v = v.replace(/calc\((-?[\d.]+px)\)/g, "$1");
    v = v.replace(
      /calc\((\d+) ?\/ ?(\d+) ?\* ?100%\)/g,
      (_, a: string, b: string) => `${round((Number(a) / Number(b)) * 100)}%`,
    );
  } while (v !== prev);
  return v;
}

function round(n: number): number {
  return Math.round(n * 1000) / 1000;
}

/** Split a selector list at top-level commas. */
function splitTop(s: string, sep = ","): string[] {
  const out: string[] = [];
  let depth = 0;
  let start = 0;
  for (let i = 0; i < s.length; i++) {
    const ch = s[i]!;
    if (ch === "(" || ch === "[") depth++;
    else if (ch === ")" || ch === "]") depth--;
    else if (ch === sep && depth === 0) {
      out.push(s.slice(start, i).trim());
      start = i + 1;
    }
  }
  out.push(s.slice(start).trim());
  return out;
}

type Cond =
  | { kind: "at"; key: string }
  | { kind: "pseudo"; key: string }
  | { kind: "element"; key: string }
  | { kind: "ancestor"; key: string }
  | { kind: "skip" }
  | { kind: "bump" };

/** One nested prelude as a StyleX condition, or a reason it is not one. */
function condition(prelude: string): Cond | string {
  if (prelude.startsWith("@")) {
    if (COLOR_MIX_SUPPORTS.test(prelude)) return { kind: "skip" };
    const named = MEDIA_NAMES[prelude];
    if (named) return { kind: "at", key: `[${named}]` };
    if (/^@(media|supports|container)\b/.test(prelude))
      return { kind: "at", key: JSON.stringify(prelude) };
    return `at-rule ${prelude}`;
  }
  const parts = splitTop(prelude);
  if (parts.length > 1) {
    if (parts.some((p) => p.includes("[data-minibar]")))
      return "new-layout variant: decide how this area knows the new layout (a prop, a context, or a marker on the shell), then pass the style conditionally";
    return `selector list ${prelude}`;
  }
  const sel = parts[0]!;
  // `&&` is a specificity bump on the element itself: tailwind.css doubles
  // `text-accent` so its readable ink beats the theme's generic colour
  // utility. Same element; its value is applied last so it wins.
  if (sel === "&&") return { kind: "bump" };
  // group-* and peer-*: Tailwind spells them as an :is(:where(.group)... *).
  const group = sel.match(
    /^&:is\(:where\(\.(group|peer)(?:\\\/([\w-]+))?\)(.*) (\*|~ \*)\)$/,
  );
  if (group) {
    const [, kind, name, state] = group;
    const pseudo =
      (state ?? "").replace(/^\[/, ":is([").replace(/\]$/, "])") || ":hover";
    const marker = name ? `${name}Marker` : undefined;
    const fn = kind === "group" ? "ancestor" : "siblingBefore";
    return {
      kind: "ancestor",
      key: `[stylex.when.${fn}(${JSON.stringify(pseudo)}${marker ? `, ${marker}` : ""})]`,
    };
  }
  if (!sel.startsWith("&")) return `selector ${sel}`;
  const rest = sel.slice(1);
  if (/^::[\w-]+$/.test(rest)) return { kind: "element", key: rest };
  if (rest === "::placeholder" || rest === "::selection")
    return { kind: "element", key: rest };
  // Pseudo-classes and attribute selectors on the element itself.
  if (/^(?::[\w-]+(?:\((?:[^()]|\([^()]*\))*\))?|\[[^\]]+\])+$/.test(rest)) {
    const key = rest
      .replace(/\[([^\]]+)\]/g, ":is([$1])")
      .replace(/:where\(/g, ":is(");
    return { kind: "pseudo", key: JSON.stringify(key) };
  }
  if (/^:[\w-]+(\(.*\))?::[\w-]+$/.test(rest))
    return `pseudo-class on a pseudo-element (${rest}): put the condition inside the pseudo-element's own style`;
  return `selector ${sel}: StyleX styles an element only from itself; move the style onto the element it targets`;
}

function emptyStyle(): Style {
  return { props: new Map(), pseudoElements: new Map() };
}

function setValue(style: Style, prop: string, path: string[], leaf: Leaf) {
  let tree: Tree | undefined = style.props.get(prop);
  if (!tree) {
    tree = { conds: new Map() };
    style.props.set(prop, tree);
  }
  for (const key of path) {
    let next: Tree | undefined = tree.conds.get(key);
    if (!next) {
      next = { conds: new Map() };
      tree.conds.set(key, next);
    }
    tree = next;
  }
  tree.default = leaf;
}

function treeCode(tree: Tree, indent: string): string {
  if (!tree.conds.size) return tree.default ? tree.default.code : "null";
  const inner = indent + "  ";
  const lines = [`default: ${tree.default ? tree.default.code : "null"},`];
  for (const [k, sub] of tree.conds)
    lines.push(`${k}: ${treeCode(sub, inner)},`);
  return `{\n${lines.map((l) => inner + l).join("\n")}\n${indent}}`;
}

function styleCode(style: Style, indent: string): string {
  const inner = indent + "  ";
  const lines: string[] = [];
  for (const [prop, tree] of style.props) {
    const key =
      /^[A-Za-z]\w*$/.test(prop) && prop !== "cornerShape"
        ? prop
        : JSON.stringify(prop);
    lines.push(`${inner}${key}: ${treeCode(tree, inner)},`);
  }
  for (const [el, sub] of style.pseudoElements)
    lines.push(`${inner}${JSON.stringify(el)}: ${styleCode(sub, inner)},`);
  return lines.length ? `{\n${lines.join("\n")}\n${indent}}` : "{}";
}

export async function convert(classString: string): Promise<Conversion> {
  tokens ??= loadTokens();
  const notes: Note[] = [];
  const plain: string[] = [];
  const groups = new Set<string>();
  const root = emptyStyle();
  let hasRaw = false;

  // Tailwind's own sort order decides which of two utilities wins, so read
  // the rules back in the order the compiler emits them.
  const candidates = [...new Set(classString.split(/\s+/).filter(Boolean))];
  await ensure(candidates);
  const valid = new Set<string>();
  const all: Node[] = [];
  const ruleOwner = new Map<Node, string>();
  const owned = candidates
    .filter((c) => ruleIndex.has(c))
    .sort((x, y) => ruleIndex.get(x)!.pos - ruleIndex.get(y)!.pos);
  for (const c of owned) {
    valid.add(c);
    for (const block of ruleIndex.get(c)!.blocks) {
      all.push(block);
      ruleOwner.set(block, c);
    }
  }
  for (const c of candidates) if (!valid.has(c)) plain.push(c);

  // First pass: every `--tw-*` a utility sets, by condition path.
  type Pending = {
    candidate: string;
    path: string[];
    element: string | null;
    prop: string;
    value: string;
  };
  const pending: Pending[] = [];
  const bumped = new Set<Pending>();
  const twVars = new Map<string, string>(); // `${pathKey}|${name}` -> value

  function walk(
    nodes: Node[],
    candidate: string,
    path: string[],
    element: string | null,
    bump = false,
  ) {
    for (const node of nodes) {
      if (node.kind === "decl") {
        if (node.prop.startsWith("--tw-") || LOCAL_VARS.has(node.prop)) {
          twVars.set(`${path.join("|")}|${node.prop}`, node.value);
          continue;
        }
        const entry = {
          candidate,
          path,
          element,
          prop: node.prop,
          value: node.value,
        };
        pending.push(entry);
        if (bump) bumped.add(entry);
        continue;
      }
      const cond = condition(node.prelude);
      if (typeof cond === "string") {
        notes.push({ candidate, message: cond });
        continue;
      }
      if (cond.kind === "skip" || cond.kind === "bump") {
        walk(
          node.children,
          candidate,
          path,
          element,
          bump || cond.kind === "bump",
        );
      } else if (cond.kind === "element") {
        if (element) {
          notes.push({
            candidate,
            message: `nested pseudo-elements ${element}${cond.key}`,
          });
          continue;
        }
        if (path.length)
          notes.push({
            candidate,
            message: `${path.join(" ")} then ${cond.key}: StyleX puts conditions inside the pseudo-element; check the result`,
          });
        walk(node.children, candidate, path, cond.key, bump);
      } else {
        walk(node.children, candidate, [...path, cond.key], element, bump);
      }
    }
  }

  for (const node of all) {
    if (node.kind !== "block") continue;
    const candidate = ruleOwner.get(node);
    if (!candidate) continue;
    const shared = SHARED_STYLES[candidate];
    if (shared) {
      notes.push({
        candidate,
        message: `compose ${shared} in the same stylex.props call`,
      });
      continue;
    }
    walk(node.children, candidate, [], null);
  }

  function resolveVars(value: string, path: string[]): string {
    let v = value;
    for (let guard = 0; guard < 8; guard++) {
      const next = v.replace(
        /var\((--[\w-]+)(?:,\s*((?:[^()]|\((?:[^()]|\([^()]*\))*\))*))?\)/g,
        (whole, name: string, fallback?: string) => {
          if (name.startsWith("--tw-") || LOCAL_VARS.has(name)) {
            for (let i = path.length; i >= 0; i--) {
              const hit = twVars.get(`${path.slice(0, i).join("|")}|${name}`);
              if (hit !== undefined) return hit;
            }
            // A shadow's tint stays a hook a surface can set.
            if (name === "--tw-shadow-color") return whole;
            if (fallback !== undefined) return fallback;
            return initial.get(name) ?? "";
          }
          const theme = themeVars.get(name);
          if (theme !== undefined) return theme;
          return whole;
        },
      );
      if (next === v) break;
      v = next;
    }
    return evalCalc(v)
      .replace(/, --tw-gradient-(?:from|via|to)/g, "")
      .replace(/\s+/g, " ")
      .trim();
  }

  for (const p of [
    ...pending.filter((x) => !bumped.has(x)),
    ...pending.filter((x) => bumped.has(x)),
  ]) {
    let value = resolveVars(p.value, p.path);
    const important = /\s*!important$/.test(value);
    if (important) {
      value = value.replace(/\s*!important$/, "");
      notes.push({
        candidate: p.candidate,
        message:
          "!important: StyleX has none; settle the conflict by argument order instead",
      });
    }
    const prop = camel(p.prop);
    const leaf = {
      ...leafFor(prop, value),
      candidate: p.candidate,
      prop,
      value,
    };
    let target = root;
    if (p.element) {
      let el = root.pseudoElements.get(p.element);
      if (!el) {
        el = emptyStyle();
        root.pseudoElements.set(p.element, el);
      }
      target = el;
    }
    setValue(target, prop, p.path, leaf);
  }

  function leafFor(prop: string, value: string): Leaf {
    if (
      prop === "content" &&
      (value === '""' || value === "''" || value === "")
    )
      return { code: `'""'`, raw: false };
    if (value === "0px" || value === "0") return { code: "0", raw: false };
    let v = value;
    if (prop === "opacity" && /^[\d.]+%$/.test(v))
      v = String(Number(v.slice(0, -1)) / 100);
    const ref = tokens!.lookup(prop, v);
    if (ref) {
      groups.add(ref.group);
      return { code: `${ref.group}.${ref.key}`, raw: false };
    }
    const neg = v.match(/^-(.+)$/);
    if (neg) {
      const r = tokens!.lookup(prop, neg[1]!);
      if (r) {
        groups.add(r.group);
        return { code: `\`-\${${r.group}.${r.key}}\``, raw: false };
      }
    }
    const raw =
      /\b\d*\.?\d+(?:px|rem|em|vh|vw|dvh|svh)\b|#[0-9a-fA-F]{3,8}\b|\b(?:rgba?|hsla?|oklch|lab|lch)\(/.test(
        v,
      ) ||
      (/^(?:(?:min|max)?(?:Height|Width)|height|width|inset\w*|top|right|bottom|left|padding\w*|margin\w*|gap|rowGap|columnGap|\w*Radius|fontSize|fontWeight|lineHeight)$/.test(
        prop,
      ) &&
        /^-?\d*\.?\d+$/.test(v) &&
        Number(v) !== 0) ||
      /color-mix\(/.test(v);
    if (/^-?\d*\.?\d+$/.test(v) && !raw) return { code: v, raw: false };
    return { code: JSON.stringify(v), raw };
  }

  function rawNotes(style: Style) {
    const visit = (tree: Tree) => {
      const leaf = tree.default;
      if (leaf?.raw) {
        hasRaw = true;
        notes.push({
          candidate: leaf.candidate ?? "?",
          message: `raw ${leaf.prop}: ${leaf.value}; pick a token or add one`,
        });
      }
      for (const sub of tree.conds.values()) visit(sub);
    };
    for (const tree of style.props.values()) visit(tree);
    for (const sub of style.pseudoElements.values()) rawNotes(sub);
  }
  rawNotes(root);

  // base-global.css squircles any element whose class contains `rounded-`
  // (except `rounded-full`); a StyleX element has no such class, so it asks.
  if (
    candidates.some((c) => /(^|:)rounded-(?!full$|none$)/.test(c)) &&
    !root.props.has("cornerShape")
  ) {
    root.props.set("cornerShape", {
      default: { code: "corner.squircle", raw: false },
      conds: new Map(),
    });
    groups.add("corner");
  }

  for (const c of plain) {
    if (/^(group|peer)(\/[\w-]+)?$/.test(c)) {
      const name = c.split("/")[1];
      notes.push({
        candidate: c,
        message: name
          ? `marks a named group: define \`${name}Marker\` with stylex.defineMarker() in a .stylex.ts file and spread it on this element`
          : "marks a group: put stylex.defaultMarker() on this element",
      });
    }
  }

  return { code: styleCode(root, ""), groups, notes, plain, hasRaw };
}

export { normalizeValue };
