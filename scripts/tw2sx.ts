#!/usr/bin/env bun
/**
 * Translate Tailwind classes into a StyleX style object spelled in design
 * tokens, for porting feature code off Tailwind (docs/design-system.md,
 * "Porting a feature").
 *
 *   bun scripts/tw2sx.ts "flex items-center gap-2 px-3 hover:bg-hover"
 *   bun scripts/tw2sx.ts --file components/Foo.tsx   # every class string in a file
 *
 * It uses Tailwind's own compiler on styles/tailwind.css, so the result is the
 * CSS the app ships today. Values with no token, selectors StyleX cannot
 * express, and group variants are listed as notes: those are the decisions
 * left to make by hand. Class names Tailwind does not know are listed as
 * "plain": a hook for CSS or a test, a marker, or dead.
 */
import { readFileSync } from "node:fs";
import { isAbsolute, join, relative } from "node:path";
import { convert } from "./tw2sx/convert";
import { FRONTEND, validUtilities } from "./tw2sx/tailwind";

async function show(classString: string, label?: string) {
  const r = await convert(classString);
  if (label) console.log(`\n── ${label}`);
  console.log(`   ${JSON.stringify(classString)}`);
  console.log(r.code);
  if (r.plain.length) console.log(`plain: ${r.plain.join(" ")}`);
  for (const n of r.notes) console.log(`note [${n.candidate}]: ${n.message}`);
}

const args = process.argv.slice(2);
if (args[0] === "--file") {
  const path = isAbsolute(args[1]!) ? args[1]! : join(FRONTEND, args[1]!);
  const source = readFileSync(path, "utf8");
  const re = /(["'`])((?:\\.|(?!\1)[^\\])*)\1/g;
  const literals: { text: string; line: number }[] = [];
  for (const m of source.matchAll(re)) {
    const text = (
      m[1] === "`" ? m[2]!.replace(/\$\{[^}]*\}/g, " ") : m[2]!
    ).trim();
    if (!text || text.length > 2000) continue;
    literals.push({ text, line: source.slice(0, m.index).split("\n").length });
  }
  const valid = await validUtilities(
    literals.flatMap((l) => l.text.split(/\s+/)),
  );
  for (const l of literals) {
    const parts = l.text.split(/\s+/);
    if (!parts.some((p) => valid.has(p))) continue;
    // Prose that happens to contain a word like "flex" is not a class list.
    if (parts.filter((p) => valid.has(p)).length * 2 < parts.length) continue;
    await show(l.text, `${relative(FRONTEND, path)}:${l.line}`);
  }
} else if (args.length) {
  await show(args.join(" "));
} else {
  console.error('usage: bun scripts/tw2sx.ts "<classes>" | --file <path>');
  process.exit(1);
}
