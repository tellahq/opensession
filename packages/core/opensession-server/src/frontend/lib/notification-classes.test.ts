import { describe, expect, test } from "bun:test";
import {
  ONGOING_TOAST_POSITION,
  PERSISTENT_NOTICE_SHELF,
  TOAST_NOTICE_LANE,
  TRANSIENT_NOTICE_LANE,
} from "./notification-classes";

const source = await Bun.file(
  new URL("./notification-classes.ts", import.meta.url),
).text();

/** StyleX names a class `<file>__<styles>.<key>` under test. */
const style = (key: string) => `notification-classes__styles.${key}`;

/** The body of one key in the module's `stylex.create`. */
function block(key: string): string {
  const start = source.indexOf(`  ${key}: {`);
  expect(start).toBeGreaterThan(-1);
  const end = source.indexOf("\n  },", start);
  return source.slice(start, end);
}

describe("notification lanes", () => {
  test("keeps live status clear of the reading column", () => {
    expect(TRANSIENT_NOTICE_LANE).toContain(style("transientLane"));
    const lane = block("transientLane");
    expect(lane).toMatch(
      /top: \{\s*default: notice\.belowDesktopHeader,\s*\[media\.phone\]: notice\.belowHeader,/,
    );
    // The desktop right edge would otherwise hold the phone lane off the
    // screen's edge, so the phone lane resets both sides itself.
    expect(lane).toContain("right: { default: space.s16, [media.phone]: 0 }");
    expect(lane).toContain("left: { default: null, [media.phone]: 0 }");
    expect(lane).not.toContain("bottom");
  });

  test("centres toast receipts above the composer", () => {
    expect(TOAST_NOTICE_LANE).toContain(style("toastLane"));
    const lane = block("toastLane");
    expect(lane).toContain("insetInline: 0");
    expect(lane).toContain("bottom: notice.composerClearance");
    expect(lane).not.toContain("top");
  });

  test("centres ongoing status across the product in a lower lane", () => {
    expect(ONGOING_TOAST_POSITION).toContain(style("ongoing"));
    const ongoing = block("ongoing");
    expect(ongoing).toContain('position: "fixed"');
    expect(ongoing).toContain(
      'bottom: { default: space.s40, [media.phone]: "auto" }',
    );
    expect(ongoing).toContain("[media.phone]: notice.belowPaneChrome");
  });

  test("keeps durable desktop prompts in a separate shelf", () => {
    expect(PERSISTENT_NOTICE_SHELF).toContain(style("shelf"));
    const shelf = block("shelf");
    expect(shelf).toContain("bottom: space.s8");
    expect(shelf).toContain("left: space.s8");
    expect(shelf).not.toContain("media.phone");
  });
});
