import { describe, expect, test } from "bun:test";
import { readBaseCss } from "../styles/base-css-test-support";
import { PANEL_COLUMN_QUERY, PHONE_QUERY } from "./breakpoints";

const TOKENS = new URL("../ui/tokens.stylex.ts", import.meta.url);

test("the panel always has either a page column or an opaque overlay", async () => {
  const styles = await Bun.file(
    new URL("./workspace.stylex.ts", import.meta.url),
  ).text();
  const width = PANEL_COLUMN_QUERY.match(/\d+px/)?.[0];
  expect(styles).toContain(`paneNarrow: "@media (width < ${width})"`);
  expect(styles).toContain(`paneWide: "@media (width >= ${width})"`);
});

/** The number inside `(max-width: 720px)`, whatever it has been moved to. */
const boundary = Number(PHONE_QUERY.match(/(\d+)px/)?.[1]);

describe("the phone breakpoint is one boundary", () => {
  test("the constant is a max-width query", () => {
    expect(PHONE_QUERY).toMatch(/^\(max-width: \d+px\)$/);
    expect(boundary).toBeGreaterThan(0);
  });

  test("StyleX `media.phone` flips where matchMedia does", async () => {
    const tokens = await Bun.file(TOKENS).text();

    expect(tokens).toContain(`phone: "@media ${PHONE_QUERY}"`);
  });

  test("`media.desktop` is the exact complement, so no width wears neither value", async () => {
    const tokens = await Bun.file(TOKENS).text();

    expect(tokens).toContain(
      `desktop: "@media (min-width: ${boundary + 1}px)"`,
    );
  });

  test("base.css's own phone blocks agree with the constant", async () => {
    const css = await readBaseCss();
    const widths = [
      ...css.matchAll(/@media[^{]*\(max-width:\s*(\d+)px\)/g),
    ].map((m) => Number(m[1]));

    // Every max-width block in the stylesheet is the page-stack boundary.
    // A new one at a different width is not automatically wrong, but it is a
    // second breakpoint, and this file is the record that the app has one.
    expect(widths.length).toBeGreaterThan(0);
    expect([...new Set(widths)]).toEqual([boundary]);
  });
});
