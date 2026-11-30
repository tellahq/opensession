import { expect, test } from "bun:test";
import { join } from "node:path";
import {
  STYLEX_FRONTEND_SRC,
  stylexCss,
  transformStylex,
} from "./stylex-transform";

test("Button does not paint when a primitive hides it with [hidden]", async () => {
  // A questionnaire hides its inactive Previous/Next/Answer with the
  // `hidden` attribute. Button's own `display: inline-flex` outranks the UA's
  // `[hidden]` rule, so the primitive has to give it back itself.
  const path = join(STYLEX_FRONTEND_SRC, "ui/button.tsx");
  const { rules } = await transformStylex(
    path,
    await Bun.file(path).text(),
    "build",
  );
  const css = await stylexCss(rules);
  expect(css).toMatch(/\.[\w-]+:is\(\[hidden\]\)\{display:none\}/);
});
