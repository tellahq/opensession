/**
 * A conservative CSS minifier for the global stylesheet.
 *
 * Bun's CSS bundler is not used because it loses rules: of several
 * consecutive `@supports` blocks with the same condition it keeps only the
 * first (still true in Bun 1.4.5, minified or not), and StyleX emits exactly
 * that shape, one block per property. css-minify.test.ts carries a canary
 * that fails once Bun is fixed.
 *
 * This one only drops comments and the whitespace that never separates two
 * tokens: around `{ } ; , >`, after `(` and `:`, and before `)` and `!`. A
 * space before `(` (`and (`) or after `)` is always kept, and strings and
 * `url(...)` are copied unchanged. It never rewrites values or selectors.
 */
export function minifyCss(css: string): string {
  let out = "";
  let space = false;
  let i = 0;
  const n = css.length;
  const dropBefore = new Set(["{", "}", ";", ",", ">", ")", "!"]);
  const dropAfter = new Set(["{", "}", ";", ",", ">", "(", ":"]);
  const emit = (text: string) => {
    if (
      space &&
      out &&
      !dropAfter.has(out.at(-1)!) &&
      !dropBefore.has(text[0]!)
    )
      out += " ";
    space = false;
    out += text;
  };
  while (i < n) {
    const c = css[i]!;
    if (c === "/" && css[i + 1] === "*") {
      const end = css.indexOf("*/", i + 2);
      i = end === -1 ? n : end + 2;
      space = true;
      continue;
    }
    if (c === " " || c === "\n" || c === "\t" || c === "\r" || c === "\f") {
      space = true;
      i++;
      continue;
    }
    if (c === '"' || c === "'") {
      let j = i + 1;
      while (j < n && css[j] !== c) j += css[j] === "\\" ? 2 : 1;
      emit(css.slice(i, j + 1));
      i = j + 1;
      continue;
    }
    if (c === "}" && out.endsWith(";")) out = out.slice(0, -1);
    if (
      (c === "u" || c === "U") &&
      /^url\(\s*[^'"\s)]/i.test(css.slice(i, i + 6))
    ) {
      const end = css.indexOf(")", i);
      emit(css.slice(i, end === -1 ? n : end + 1));
      i = end === -1 ? n : end + 1;
      continue;
    }
    emit(c);
    i++;
  }
  return out;
}
