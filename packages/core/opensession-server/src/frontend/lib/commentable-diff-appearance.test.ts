import { describe, expect, test } from "bun:test";
import { resolveTheme } from "@pierre/diffs";
import {
  diffSurfaceStyle,
  diffAppearanceOptions,
} from "./commentable-diff-appearance";

describe("commentable diff appearance", () => {
  for (const theme of ["light", "dark"] as const) {
    test(`${theme} uses a supported GitHub syntax theme and classic indicators`, async () => {
      const options = diffAppearanceOptions(theme, true);
      const resolved = await resolveTheme(options.theme);
      expect(resolved.name).toBe(`github-${theme}-default`);
      expect(resolved.type).toBe(theme);
      expect(options.themeType).toBe(theme);
      expect(options.diffIndicators).toBe("classic");
    });

    test(`${theme} preserves the structural highlighting preference`, () => {
      expect(diffAppearanceOptions(theme, true).lineDiffType).toBe("word-alt");
      expect(diffAppearanceOptions(theme, false).lineDiffType).toBe("none");
    });

    test(`${theme} code on a ${theme} app takes the page it sits on`, () => {
      const style = diffSurfaceStyle(theme, theme);
      expect(style["--diffs-bg"]).toBe("var(--bg)");
      expect(style.backgroundColor).toBe("var(--bg)");
    });

    test(`${theme} code pinned against the app keeps its own base`, () => {
      const other = theme === "light" ? "dark" : "light";
      const style = diffSurfaceStyle(theme, other);
      expect(style["--diffs-bg"]).toBe(`var(--review-code-${theme})`);
    });

    for (const app of ["light", "dark"] as const) {
      test(`${theme} code on a ${app} app keeps numbers and context rows neutral`, () => {
        const style = diffSurfaceStyle(theme, app);
        const canvas = style["--diffs-bg"];
        for (const side of ["addition", "deletion"]) {
          expect(style[`--diffs-fg-number-${side}-override`]).toBe(
            style["--diffs-fg-number-override"],
          );
          const fill = style[`--diffs-bg-${side}-override`];
          expect(fill).toContain("50%, var(--diffs-bg)");
          // The gutter takes the full hue, a step above its softened code row.
          expect(style[`--diffs-bg-${side}-number-override`]).toBe(
            side === "addition" ? "var(--green)" : "var(--red)",
          );
          expect(style[`--diffs-bg-${side}-emphasis-override`]).toContain(
            "16%, transparent",
          );
        }
        // "Unmodified lines" rows are the file header's plate, not a hue.
        expect(style["--diffs-bg-separator-override"]).toBe(
          style["--review-file-header-bg"],
        );
        expect(style["--diffs-bg-separator-override"]).toEndWith(
          `, ${canvas})`,
        );
        // Only semantic tokens and color mixing, never a local palette. Host
        // variables cannot reference variables defined only inside the shadow.
        for (const value of Object.values(style)) {
          expect(value).not.toMatch(/#[\da-f]{3,8}\b|rgba?\(|oklch\(/i);
          expect(value).not.toContain("var(--diffs-fg-number)");
          expect(value).not.toContain("var(--blue)");
        }
      });
    }
  }
});
