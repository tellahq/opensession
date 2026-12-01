import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { RAIL_EDGE, RAIL_GUTTER, RAIL_W } from "./message-rail";
import {
  TRANSCRIPT_SYNC_SPOT,
  VIEWER_INPUT,
  VIEWER_MESSAGES,
  VIEWER_SUGGESTIONS,
} from "./session-viewer-classes";

const tokens = readFileSync(join(import.meta.dir, "viewer.stylex.ts"), "utf8");
const viewer = readFileSync(
  join(import.meta.dir, "session-viewer-classes.ts"),
  "utf8",
);

/** The body of one key in the viewer's `stylex.create`. */
function block(key: string): string {
  const start = viewer.indexOf(`  ${key}: {`);
  expect(start).toBeGreaterThan(-1);
  return viewer.slice(start, viewer.indexOf("\n  },", start));
}

describe("message rail gutter", () => {
  test("the reserved padding is the room the rail actually needs", () => {
    // This is what keeps the two from drifting: widen the rail and this fails.
    expect(RAIL_GUTTER).toBe(RAIL_W + RAIL_EDGE);
    expect(tokens).toContain(`railGutter: "${RAIL_GUTTER}px"`);
    // Shown where the rail is: a desktop width with a pointer that hovers.
    expect(tokens).toContain(
      'railGutter: "@media (min-width: 721px) and (hover: hover)"',
    );
  });

  test("the transcript and the composer keep the same gutter", () => {
    // Different edges would put the input past the column it belongs to.
    // The quick-reply row floats over the transcript on the composer's own
    // edge, so it repeats the input's padding rather than the 20px that
    // padding reads as. Measured without the gutter, the pills sat 17px
    // outside the composer. The catch-up dot sits on the same column.
    const gutter = "[viewerMedia.railGutter]: transcript.railGutter";
    for (const key of ["messages", "input", "suggestions", "syncSpot"])
      expect(block(key)).toContain(gutter);
    expect(VIEWER_MESSAGES).toContain("styles.messages");
    expect(VIEWER_INPUT).toContain("styles.input");
    expect(VIEWER_SUGGESTIONS).toContain("styles.suggestions");
    expect(TRANSCRIPT_SYNC_SPOT).toContain("styles.syncSpot");
  });
});
