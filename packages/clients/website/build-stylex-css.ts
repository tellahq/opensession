// Writes stylex.generated.css: every StyleX rule in the shared frontend,
// compiled the way the app's own build compiles it (stylex-loader.cjs rewrites
// the call sites to the same class names). Runs before `next build`/`next dev`.
import { Glob } from "bun";
import { join } from "path";
import {
  STYLEX_FRONTEND_SRC,
  stylexCss,
  transformStylex,
  usesStylex,
  type StylexRule,
} from "../../core/opensession-server/src/server/stylex-transform";

const rules: StylexRule[] = [];
const glob = new Glob("**/*.{ts,tsx}");
const files = [...glob.scanSync({ cwd: STYLEX_FRONTEND_SRC, absolute: true })]
  .filter((file) => !/\.test\.tsx?$/.test(file))
  .sort();

await Promise.all(
  files.map(async (file) => {
    const source = await Bun.file(file).text();
    if (!usesStylex(file, source)) return;
    rules.push(...(await transformStylex(file, source, "build")).rules);
  }),
);

await Bun.write(
  join(import.meta.dir, "stylex.generated.css"),
  await stylexCss(rules),
);
