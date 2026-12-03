import { describe, expect, test } from "bun:test";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { minifyCss } from "./css-minify";

const STYLES = join(import.meta.dir, "../frontend/styles");

/** The base sheet as compileAssets() stitches it, imports inlined in order. */
async function baseSheet(): Promise<string> {
  const base = await Bun.file(join(STYLES, "base.css")).text();
  const parts = await Promise.all(
    [...base.matchAll(/^@import "\.\/([^"]+)";$/gm)].map((m) =>
      Bun.file(join(STYLES, m[1]!)).text(),
    ),
  );
  let k = 0;
  return base.replace(/^@import "\.\/([^"]+)";$/gm, () => parts[k++] ?? "");
}

/** Bun's own parse of a sheet, printed minified, as a semantic fingerprint.
 *  Bun keeps an @supports condition's source spacing, so that is normalized. */
async function parsed(dir: string, name: string, css: string) {
  const file = join(dir, name);
  await writeFile(file, css);
  const out = await Bun.build({ entrypoints: [file], minify: true });
  if (!out.success) throw new AggregateError(out.logs, "css parse failed");
  return (await out.outputs[0]!.text())
    .replace(/: /g, ":")
    .replace(/ {2,}/g, " ");
}

describe("minifyCss", () => {
  test("keeps the space after var() and before a paren group", () => {
    expect(minifyCss(".a { inset: var(--a) 0 var(--b) var(--c); }")).toBe(
      ".a{inset:var(--a) 0 var(--b) var(--c)}",
    );
    expect(
      minifyCss("@media screen and (min-width: 721px) { .a { b: c } }"),
    ).toBe("@media screen and (min-width:721px){.a{b:c}}");
    expect(minifyCss(".a :is(.b) { width: calc(1px + 2px) }")).toBe(
      ".a :is(.b){width:calc(1px + 2px)}",
    );
  });

  test("copies strings and url() and drops comments", () => {
    expect(
      minifyCss(
        '/* x */ .a { content: "  a ; b  "; background: url(a b.svg) }',
      ),
    ).toBe('.a{content:"  a ; b  ";background:url(a b.svg)}');
  });

  // When this fails, Bun keeps every block: compileAssets() can go back to
  // Bun's own CSS minifier and this file can go.
  test("Bun's CSS bundler still drops repeated @supports blocks", async () => {
    const dir = await mkdtemp(join(tmpdir(), "css-minify-"));
    try {
      const block = (c: string, d: string) =>
        `@supports (animation-timeline: scroll()) { .${c} { ${d} } }`;
      const out = await parsed(
        dir,
        "supports.css",
        [
          block("a", "animation-duration: 1ms"),
          block("b", "animation-name: x"),
        ].join("\n"),
      );
      expect(out).not.toContain(".b{");
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });

  test("the base sheet parses the same before and after", async () => {
    const dir = await mkdtemp(join(tmpdir(), "css-minify-"));
    try {
      const src = await baseSheet();
      const min = minifyCss(src);
      expect(min.length).toBeLessThan(src.length);
      expect(await parsed(dir, "min.css", min)).toBe(
        await parsed(dir, "src.css", src),
      );
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });
});
