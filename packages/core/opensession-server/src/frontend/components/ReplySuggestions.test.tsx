import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import type { ReplySuggestion } from "../lib/reply-suggestions";
import {
  ACTION_CLEARANCE,
  ACTION_WITH_REPLIES_CLEARANCE,
  SCROLL_ACTION_CLEARANCE,
  SUGGESTIONS_CLEARANCE,
  VIEWER_ACTION_ROW,
  VIEWER_ACTION_ROW_WITH_SCROLL,
} from "../lib/session-viewer-classes";

const viewerClasses = readFileSync(
  join(import.meta.dir, "../lib/session-viewer-classes.ts"),
  "utf8",
);
const viewerTokens = readFileSync(
  join(import.meta.dir, "../lib/viewer.stylex.ts"),
  "utf8",
);
/** StyleX names a class `<file>__<styles>.<key>` under test. */
const style = (key: string) => `session-viewer-classes__styles.${key}`;

const { ReplySuggestions } = await import("./ReplySuggestions");

const suggestions: ReplySuggestion[] = [
  {
    label: "Fix both",
    text: "Fix both the queue race and the stale cache read, then run bun test.",
  },
  { label: "Only step 1", text: "Only fix step 1 for now and stop there." },
];

describe("ReplySuggestions", () => {
  test("shows the short label and carries the full text as the accessible name", () => {
    const html = renderToStaticMarkup(
      <ReplySuggestions suggestions={suggestions} onPick={() => {}} />,
    );

    expect(html).toContain(">Fix both<");
    expect(html).toContain(">Only step 1<");
    // The sentence is what actually lands in the draft, so a screen reader
    // hears it rather than the two-word shorthand.
    expect(html).toContain(
      'aria-label="Fix both the queue race and the stale cache read, then run bun test."',
    );
  });

  test("renders one scrolling row rather than wrapping above the composer", () => {
    const html = renderToStaticMarkup(
      <ReplySuggestions suggestions={suggestions} onPick={() => {}} />,
    );

    expect(html).toContain("styles.row");
    // Each chip is the floating pill's chip form, which never wraps its label.
    expect(html).toContain("floatingPill.chip");
    const source = readFileSync(
      join(import.meta.dir, "ReplySuggestions.tsx"),
      "utf8",
    );
    expect(source).toContain('overflowX: "auto"');
    expect(source).toContain('":is([data-overflow-end])": color.transparent');
    expect(source).not.toContain("flexWrap");
  });

  test("the pills start on the composer's own content rail", () => {
    // The row's left padding is the 4px it reserves for the pills' cast
    // shadow plus the composer's own content inset, which is what puts the
    // first pill where the draft it is offering starts. It cannot read that
    // inset as a variable (the composer declares it on itself), so this is
    // what keeps the two from drifting.
    const px = (source: string, pattern: RegExp) =>
      Number(pattern.exec(source)?.[1]);
    const SHADOW_PAD = 4;

    // The composer box's `--composer-inset-left`, in its area token file.
    const box = readFileSync(
      join(import.meta.dir, "../lib/composer.stylex.ts"),
      "utf8",
    );
    expect(viewerClasses).toMatch(
      /paddingLeft: \{\s*default: viewerHeader\.suggestionsInset,\s*\[media\.phone\]: viewerHeader\.suggestionsInsetPhone,/,
    );
    expect(px(viewerTokens, /suggestionsInset: "(\d+)px"/)).toBe(
      SHADOW_PAD + px(box, /\binsetExpanded:\s*"(\d+)px"/),
    );
    expect(px(viewerTokens, /suggestionsInsetPhone: "(\d+)px"/)).toBe(
      SHADOW_PAD + px(box, /\binsetExpandedPhone:\s*"(\d+)px"/),
    );
  });

  test("the transcript keeps clear of whatever the band is carrying", () => {
    // The band floats on the transcript, so the only thing holding the last
    // line of an answer out from under it is this padding. It has to cover
    // the tallest thing in the band plus however far the band stands off the
    // composer, or the standoff eats into the 16px the reading ends on.
    const PILL_HEIGHT = 28; // `geometry.floatingChip`, the reply chip's height.
    const PILL_HEIGHT_PHONE = 36; // `geometry.floatingChipPhone`.
    const SCROLL_HEIGHT = 32; // `min-h-8` on the reading action.
    const NEXT_HEIGHT = 40; // `min-h-10` on the Next button in SessionViewer.
    const NEXT_HEIGHT_PHONE = 48; // `h-12` on the phone action bar.
    const PHONE_ROW_GAP = 8;
    const clearance = (key: string) =>
      Number(new RegExp(`\\s${key}: "(\\d+)px"`).exec(viewerTokens)?.[1]);
    // The band's own bottom padding (`suggestions`, a `space` step).
    const band = viewerClasses.slice(viewerClasses.indexOf("  suggestions: {"));
    const standoff = Number(/paddingBottom: space\.s(\d+)/.exec(band)?.[1]);

    expect(standoff).toBeGreaterThan(0);
    expect(clearance("replies")).toBe(PILL_HEIGHT + standoff);
    expect(clearance("repliesPhone")).toBe(PILL_HEIGHT_PHONE + standoff);
    expect(clearance("scrollAction")).toBe(SCROLL_HEIGHT + standoff);
    expect(clearance("next")).toBe(NEXT_HEIGHT + standoff);
    expect(clearance("nextPhone")).toBe(NEXT_HEIGHT_PHONE + standoff);
    expect(clearance("nextWithRepliesPhone")).toBe(
      PILL_HEIGHT_PHONE + PHONE_ROW_GAP + NEXT_HEIGHT_PHONE + standoff,
    );
    expect(clearance("none")).toBe(0);

    expect(SUGGESTIONS_CLEARANCE).toContain(style("suggestionsClearance"));
    expect(SCROLL_ACTION_CLEARANCE).toContain(style("scrollActionClearance"));
    expect(ACTION_CLEARANCE).toContain(style("actionClearance"));
    expect(ACTION_WITH_REPLIES_CLEARANCE).toContain(
      style("actionWithRepliesClearance"),
    );
    // With the keyboard up the phone Next row hides, and only the reply row
    // is left to clear.
    expect(viewerClasses).toMatch(
      /default: clearance\.nextPhone,\s*\[KB_OPEN\]: clearance\.none,/,
    );
    expect(viewerClasses).toMatch(
      /default: clearance\.nextWithRepliesPhone,\s*\[KB_OPEN\]: clearance\.repliesPhone,/,
    );
  });

  test("desktop keeps Next on the input's right edge", () => {
    expect(VIEWER_ACTION_ROW).toContain(style("actionRow"));
    expect(viewerClasses).toMatch(
      /actionRow: \{[^}]*justifyContent: "flex-end"/,
    );
  });

  test("desktop centers the reading action between replies and Next", () => {
    expect(VIEWER_ACTION_ROW_WITH_SCROLL).toContain(
      style("actionRowWithScroll"),
    );
    expect(viewerClasses).toContain(
      'display: { default: "flex", [media.desktop]: "grid" }',
    );
    expect(viewerTokens).toContain(
      'actionRowColumns: "minmax(0, 1fr) auto minmax(0, 1fr)"',
    );
  });

  test("phone stacks chips above the centered action bar", () => {
    expect(viewerClasses).toContain(
      'flexDirection: { default: null, [media.phone]: "column" }',
    );
    expect(viewerClasses).toContain(
      "gap: { default: space.s12, [media.phone]: space.s8 }",
    );
    expect(viewerClasses).toContain(
      "paddingRight: { default: space.s20, [media.phone]: 0 }",
    );
  });

  test("renders nothing at all when there is nothing to suggest", () => {
    expect(
      renderToStaticMarkup(
        <ReplySuggestions suggestions={[]} onPick={() => {}} />,
      ),
    ).toBe("");
  });
});
