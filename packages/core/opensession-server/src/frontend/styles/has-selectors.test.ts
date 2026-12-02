import { Glob } from "bun";
import { expect, test } from "bun:test";
import { join } from "node:path";
import {
  STYLEX_FRONTEND_SRC,
  transformStylex,
  usesStylex,
} from "../../server/stylex-transform";
import { nonSubjectHas } from "./has-selectors";

/**
 * A `:has()` nested in another element's condition, such as
 * `:is(.app:has(.session-tabs) *)` or what `stylex.when.ancestor(":has(…)")`
 * compiles to (`:where(.marker:has(…) *)`), is one Chrome cannot scope: every
 * DOM change anywhere on the page restyles the whole document. React rewrites
 * the composer textarea's text on every keystroke, so nine such rules made
 * typing lag in proportion to the size of the page. Put the state on the
 * ancestor from JS instead (hooks/useAncestorFlag.ts), or move the styled
 * part so a sibling selector reaches it.
 */
test("no :has() outside the selector's subject", async () => {
  const offenders: string[] = [];
  const files = [
    ...new Glob("**/*.{ts,tsx,css}").scanSync({ cwd: STYLEX_FRONTEND_SRC }),
  ].filter((rel) => !/\.test\.tsx?$/.test(rel));
  await Promise.all(
    files.map(async (rel) => {
      const path = join(STYLEX_FRONTEND_SRC, rel);
      const source = await Bun.file(path).text();
      // StyleX only takes literals from the file itself, so a file without
      // the text cannot emit the selector.
      if (!source.includes(":has(")) return;
      const selectors: string[] = [];
      if (rel.endsWith(".css")) {
        const css = source.replace(/\/\*[\s\S]*?\*\//g, "");
        for (const match of css.matchAll(/([^{}]+)\{/g))
          selectors.push(...match[1].split(/,(?![^()]*\))/));
      } else if (usesStylex(path, source)) {
        const { rules } = await transformStylex(path, source, "build");
        // Drop the at-rules a rule sits in, `@media (…){.x{…}}`, or the
        // constant that stands for one until the sheet is assembled,
        // `var(--x){.x{…}}`.
        for (const [, { ltr }] of rules)
          selectors.push(
            ltr.replace(/^(?:(?:@[^{]+|var\(--[\w-]+\))\{)+/, "").split("{")[0],
          );
      }
      for (const selector of selectors)
        if (nonSubjectHas(selector))
          offenders.push(`${rel}: ${selector.trim()}`);
    }),
  );
  expect(offenders.sort()).toEqual([]);
}, 60_000);

test("nonSubjectHas tells a nested :has() from the subject's own", () => {
  for (const selector of [
    ".x:where(.m:has(+ li:hover) *)::after",
    ".x:is(.app:has(.tabs) *)::before",
    ".x:is(.app:not(:has(.overlay)) *)",
    ".x:where(.m:is(.g:has(> .band) + div) *)",
    ".x:where(.m:has(.y) ~ *)",
  ])
    expect(nonSubjectHas(selector)).toBe(true);
  for (const selector of [
    ".x:has(+ li:hover)::after",
    ".x:is([data-new-layout] *):has(.row > :not(:empty))",
    ".x:not(:has(.y))",
    ".x:where(:has(.m:hover))",
    "html[data-lightbox-composer] .viewer-input > :has(.composer)",
    ".x:where(.m:is(.g[data-band] + div) *)",
  ])
    expect(nonSubjectHas(selector)).toBe(false);
});
