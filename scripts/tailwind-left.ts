#!/usr/bin/env bun
/**
 * How much Tailwind is left in the web frontend: every string literal whose
 * words are mostly utilities Tailwind compiles, counted per file and per area.
 * The migration to StyleX (docs/design-system.md) is done when this prints 0.
 *
 *   bun scripts/tailwind-left.ts              # areas, biggest first
 *   bun scripts/tailwind-left.ts --files      # every file with any left
 *   bun scripts/tailwind-left.ts components/sidebar   # one path prefix
 *   bun scripts/tailwind-left.ts --json       # { total, files: { path: n } }
 *
 * Literals inside `stylex.create` / `defineConsts` are StyleX values, not
 * class lists, and are skipped. A literal counts only when at least half its
 * words are utilities, so prose that happens to say "flex" does not.
 */
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { FRONTEND, validUtilities } from "./tw2sx/tailwind";

function sourceFiles(dir: string, out: string[] = []): string[] {
  for (const entry of readdirSync(dir)) {
    const path = join(dir, entry);
    if (statSync(path).isDirectory()) sourceFiles(path, out);
    else if (/\.tsx?$/.test(entry) && !entry.endsWith(".d.ts")) out.push(path);
  }
  return out;
}

/** [start, end) ranges of `stylex.create(...)` and friends' argument lists. */
function stylexRanges(source: string): [number, number][] {
  const ranges: [number, number][] = [];
  const re =
    /stylex\.(?:create|defineConsts|defineVars|createTheme|keyframes)\s*\(/g;
  for (const m of source.matchAll(re)) {
    let depth = 0;
    let i = m.index! + m[0].length - 1;
    for (; i < source.length; i++) {
      const ch = source[i];
      if (ch === "(") depth++;
      else if (ch === ")" && --depth === 0) break;
    }
    ranges.push([m.index!, i]);
  }
  return ranges;
}

type Literal = { words: string[]; line: number };

function literals(source: string): Literal[] {
  const stripped = source.replace(
    /\/\*[\s\S]*?\*\/|(?<![:"'`\\])\/\/[^\n]*/g,
    (c) => c.replace(/[^\n]/g, " "),
  );
  const skip = stylexRanges(stripped);
  const out: Literal[] = [];
  for (const m of stripped.matchAll(/(["'`])((?:\\.|(?!\1)[^\\])*)\1/g)) {
    const at = m.index!;
    if (skip.some(([a, b]) => at > a && at < b)) continue;
    if (/\b(?:from|import)\s*$/.test(stripped.slice(Math.max(0, at - 12), at)))
      continue;
    const text = m[1] === "`" ? m[2]!.replace(/\$\{[^}]*\}/g, " ") : m[2]!;
    const words = text.split(/\s+/).filter(Boolean);
    if (words.length)
      out.push({ words, line: stripped.slice(0, at).split("\n").length });
  }
  return out;
}

export async function tailwindLeft(): Promise<Map<string, number>> {
  const files = sourceFiles(FRONTEND).sort();
  const perFile = new Map<string, Literal[]>();
  const all: string[] = [];
  for (const path of files) {
    const lits = literals(readFileSync(path, "utf8"));
    perFile.set(relative(FRONTEND, path), lits);
    for (const l of lits) all.push(...l.words);
  }
  const valid = await validUtilities(all);
  const counts = new Map<string, number>();
  for (const [path, lits] of perFile) {
    let n = 0;
    for (const l of lits) {
      const hits = l.words.filter((w) => valid.has(w)).length;
      if (hits && hits * 2 >= l.words.length) n += hits;
    }
    if (n) counts.set(path, n);
  }
  return counts;
}

if (import.meta.main) {
  const args = process.argv.slice(2);
  const counts = await tailwindLeft();
  const prefix = args.find((a) => !a.startsWith("--"));
  const rows = [...counts].filter(([p]) => !prefix || p.startsWith(prefix));
  const total = rows.reduce((s, [, n]) => s + n, 0);
  if (args.includes("--json")) {
    console.log(
      JSON.stringify({ total, files: Object.fromEntries(rows) }, null, 2),
    );
  } else if (args.includes("--files") || prefix) {
    for (const [p, n] of rows.sort((a, b) => b[1] - a[1]))
      console.log(`${String(n).padStart(5)}  ${p}`);
    console.log(
      `${String(total).padStart(5)}  total utilities in ${rows.length} files`,
    );
  } else {
    const areas = new Map<string, [number, number]>();
    for (const [p, n] of rows) {
      const parts = p.split("/");
      const area =
        parts.length > 2
          ? parts.slice(0, 2).join("/")
          : parts.length > 1
            ? `${parts[0]}/*`
            : p;
      const [s, f] = areas.get(area) ?? [0, 0];
      areas.set(area, [s + n, f + 1]);
    }
    for (const [a, [n, f]] of [...areas].sort((x, y) => y[1][0] - x[1][0]))
      console.log(
        `${String(n).padStart(6)}  ${String(f).padStart(4)} files  ${a}`,
      );
    console.log(
      `${String(total).padStart(6)}  total utilities in ${rows.length} files`,
    );
  }
}
