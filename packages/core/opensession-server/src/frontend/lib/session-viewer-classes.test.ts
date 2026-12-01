import { expect, test } from "bun:test";
import {
  VIEWER_HEADER_ACTIONS,
  VIEWER_INPUT,
  VIEWER_MESSAGES,
} from "./session-viewer-classes";

// The stacking layers, bottom to top (base-theme.css `--layer-*`).
const baseTheme = await Bun.file(
  new URL("../styles/base-theme.css", import.meta.url),
).text();
function layer(name: string): number {
  return Number(new RegExp(`--layer-${name}: (\\d+);`).exec(baseTheme)?.[1]);
}

const source = await Bun.file(
  new URL("./session-viewer-classes.ts", import.meta.url),
).text();
const tokens = await Bun.file(
  new URL("./viewer.stylex.ts", import.meta.url),
).text();

/** StyleX names a class `<file>__<styles>.<key>` under test. */
const style = (key: string) => `session-viewer-classes__styles.${key}`;

/** The body of one key in the module's `stylex.create`. */
function block(key: string): string {
  const start = source.indexOf(`  ${key}: {`);
  expect(start).toBeGreaterThan(-1);
  return source.slice(start, source.indexOf("\n  },", start));
}

test("the desktop tab strip cannot cover the header actions", () => {
  expect(VIEWER_HEADER_ACTIONS).toContain(style("headerActions"));
  const actions = block("headerActions");
  expect(actions).toContain('position: "relative"');
  expect(actions).toContain("zIndex: layer.headerActions");
});

test("the summary card in the header actions clears the chat's sticky prompt", () => {
  // The card is portaled into this row, so the row's step is the card's. The
  // sticky prompt pill over the top of the chat is `layer.float`.
  expect(layer("header-actions")).toBeGreaterThan(layer("float"));
});

test("the focused phone composer is fixed close to the keyboard edge", () => {
  // Do not leave placement to Safari's focus pan: anchor the input to the
  // viewport. Fixed bottom already follows the visible keyboard edge, so adding
  // the measured keyboard height again would lift the composer far above it.
  expect(VIEWER_INPUT).toContain(style("input"));
  const input = block("input");
  expect(input).toContain(
    '[media.phone]: { default: "relative", [KB_OPEN]: "fixed" }',
  );
  expect(input).toMatch(
    /bottom: \{\s*default: null,\s*\[media\.phone\]: \{ default: null, \[KB_OPEN\]: 0 \}/,
  );
  expect(input).toContain("[KB_OPEN]: space.s8");
  expect(input).not.toMatch(/Keyboard|kb-inset/);
});

test("the focused phone transcript clears the keyboard and complete composer", async () => {
  expect(VIEWER_MESSAGES).toContain(style("messages"));
  expect(block("messages")).toContain(
    "[KB_OPEN]: transcript.messagesPadBottomKeyboard",
  );
  expect(tokens).toContain("var(--kb-inset, 0px)");
  expect(tokens).toContain("var(--viewer-input-height, 64px)");

  const reader = await Bun.file(
    new URL("../hooks/useTranscriptReaderController.ts", import.meta.url),
  ).text();
  expect(reader).toContain('"--viewer-input-height"');
  expect(reader).toContain("new ResizeObserver(measure)");
  expect(reader).toContain('observe(viewerInput, { box: "border-box" })');
});
