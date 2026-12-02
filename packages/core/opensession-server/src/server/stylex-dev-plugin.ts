/**
 * StyleX for the OPENSESSION_DEV=1 HMR server. bunfig.toml lists this under
 * `[serve.static] plugins`, which is the one hook Bun's HTML-import dev server
 * offers; without it every `stylex.create` throws on load and the app renders
 * nothing. Production compiles through frontend-build.ts instead, with the
 * same transform (stylex-transform.ts).
 *
 * Each compiled file's rules are kept by path and the whole sheet is rewritten
 * to DEV_STYLEX_CSS, which /stylex.css serves (routes/static-assets.ts). A
 * reload picks up new rules; HMR swaps the JS but not that sheet.
 *
 * The sheet is written once the loads settle, not after each file: rendering
 * it walks every rule so far, so a write per file made a cold bundle of a few
 * hundred StyleX files quadratic, minutes of main-thread work during which
 * the dev server answered nothing. /stylex.css waits for a pending write.
 */
import type { BunPlugin } from "bun";
import { mkdir, writeFile } from "fs/promises";
import { dirname, join } from "path";
import {
  STYLEX_REPO_ROOT,
  stylexCss,
  transformStylex,
  usesStylex,
  type StylexRule,
} from "./stylex-transform";

export const DEV_STYLEX_CSS = join(
  STYLEX_REPO_ROOT,
  ".frontend-dist",
  ".stylex-dev.css",
);

const rulesByFile = new Map<string, StylexRule[]>();
let writing: Promise<void> = Promise.resolve();
/** Quiet time after the last compiled file before the sheet is written. */
const SHEET_SETTLE_MS = 150;
let settleTimer: ReturnType<typeof setTimeout> | undefined;
let settled: (() => void) | undefined;
// Read by devStylexCss (frontend-build.ts): the write a request should wait
// for. On globalThis because Bun loads this plugin apart from the server's
// own module graph.
const g = globalThis as { __stylexDevSheet?: Promise<void> };

function writeSheet(): Promise<void> {
  writing = writing.then(async () => {
    const css = await stylexCss([...rulesByFile.values()].flat());
    await mkdir(dirname(DEV_STYLEX_CSS), { recursive: true });
    await writeFile(DEV_STYLEX_CSS, css);
  });
  return writing;
}

function scheduleSheet(): void {
  if (!settled)
    g.__stylexDevSheet = new Promise<void>((resolve) => {
      settled = resolve;
    });
  clearTimeout(settleTimer);
  settleTimer = setTimeout(() => {
    const done = settled;
    settled = undefined;
    void writeSheet()
      .catch((error) =>
        console.error("[stylex-dev] sheet write failed:", error),
      )
      .then(() => done?.());
  }, SHEET_SETTLE_MS);
}

const plugin: BunPlugin = {
  name: "opensession-stylex-dev",
  setup(build) {
    build.onLoad({ filter: /\.[jt]sx?$/ }, async (args) => {
      const source = await Bun.file(args.path).text();
      if (!usesStylex(args.path, source)) return undefined;
      const { code, rules } = await transformStylex(args.path, source, "dev");
      rulesByFile.set(args.path, rules);
      scheduleSheet();
      return {
        contents: code,
        loader: args.path.endsWith(".tsx") ? "tsx" : "ts",
      };
    });
  },
};

export default plugin;
