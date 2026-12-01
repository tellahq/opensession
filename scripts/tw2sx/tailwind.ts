/**
 * Tailwind's own compiler, loaded against the app's `styles/tailwind.css`, so
 * a class string resolves to exactly the CSS the app ships. Shared by
 * `scripts/tw2sx.ts` (translate a class string to StyleX) and
 * `scripts/tailwind-left.ts` (count what is left to migrate).
 */
import { compile } from "tailwindcss";
import { dirname, join, resolve } from "node:path";
import { readFileSync } from "node:fs";

export const REPO_ROOT = resolve(import.meta.dir, "../..");
export const FRONTEND = join(
  REPO_ROOT,
  "packages/core/opensession-server/src/frontend",
);
const STYLES = join(FRONTEND, "styles");
const TAILWIND_PKG = dirname(
  Bun.resolveSync("tailwindcss/package.json", REPO_ROOT),
);

export type Compiler = { build(candidates: string[]): string };

let cached: Promise<Compiler> | null = null;

/** The app's Tailwind compiler, without `@source` scanning. */
export function tailwind(): Promise<Compiler> {
  cached ??= (async () => {
    const entry = readFileSync(join(STYLES, "tailwind.css"), "utf8");
    const compiler = await compile(entry, {
      base: STYLES,
      async loadStylesheet(id: string, base: string) {
        const path = id.startsWith("tailwindcss")
          ? join(
              TAILWIND_PKG,
              id === "tailwindcss"
                ? "index.css"
                : id.slice("tailwindcss/".length),
            )
          : resolve(base, id);
        return {
          path,
          base: dirname(path),
          content: readFileSync(path, "utf8"),
        };
      },
      async loadModule() {
        throw new Error("tailwind.css loads no modules");
      },
    });
    return compiler;
  })();
  return cached;
}

/** Unescape a CSS class selector back to the candidate that produced it. */
export function unescapeClass(sel: string): string {
  return sel.replace(/\\([0-9a-fA-F]{1,6}\s?|.)/g, (_, ch: string) =>
    /^[0-9a-fA-F]{1,6}\s?$/.test(ch) && ch.length > 1
      ? String.fromCodePoint(parseInt(ch.trim(), 16))
      : ch,
  );
}

/**
 * Which of `candidates` Tailwind turns into CSS. One build for the whole set:
 * every top-level `.class` selector it emits names a valid candidate.
 */
export async function validUtilities(
  candidates: Iterable<string>,
): Promise<Set<string>> {
  const list = [...new Set(candidates)];
  const css = (await tailwind()).build(list);
  const wanted = new Set(list);
  const found = new Set<string>();
  for (const m of css.matchAll(/(?:^|[\s,}])\.((?:\\.|[A-Za-z0-9_-])+)/g)) {
    const name = unescapeClass(m[1]!);
    if (wanted.has(name)) found.add(name);
  }
  return found;
}
