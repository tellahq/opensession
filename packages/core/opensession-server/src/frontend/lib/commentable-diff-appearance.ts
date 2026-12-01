import type { CSSProperties } from "react";
import type { BaseDiffOptions } from "@pierre/diffs";

// Pierre supports these Shiki themes directly. Match the shared code highlighter
// without importing its full grammar registry or registering duplicate themes.
export function diffAppearanceOptions(
  theme: "light" | "dark",
  structuralHighlighting: boolean,
) {
  return {
    theme: theme === "light" ? "github-light-default" : "github-dark-default",
    themeType: theme,
    diffIndicators: "classic",
    lineDiffType: structuralHighlighting ? "word-alt" : "none",
  } as const satisfies BaseDiffOptions;
}

// Pierre mixes line/gutter targets into its canvas again (12%/20% for code).
// Soften those targets, not the text, and retain stronger word-level emphasis.
// Neutral numbers follow the selected code canvas, not the surrounding app
// theme: an explicit light/dark code override must still be readable.
const QUIET_DIFF_COLORS = {
  "--diffs-addition-color-override": "var(--green)",
  "--diffs-deletion-color-override": "var(--red)",
  "--diffs-bg-addition-override":
    "color-mix(in srgb, var(--green) 50%, var(--diffs-bg))",
  "--diffs-bg-deletion-override":
    "color-mix(in srgb, var(--red) 50%, var(--diffs-bg))",
  // The gutter takes the full hue, a step above its code row, so changed
  // lines read at a glance down the left edge (GitHub's green gutter).
  "--diffs-bg-addition-number-override": "var(--green)",
  "--diffs-bg-deletion-number-override": "var(--red)",
  "--diffs-bg-addition-emphasis-override":
    "color-mix(in srgb, var(--green) 16%, transparent)",
  "--diffs-bg-deletion-emphasis-override":
    "color-mix(in srgb, var(--red) 16%, transparent)",
};

/* The code canvas is the page it sits on, so a tinted page (Glass, an
   accent) runs straight through the file header into the code. Only a code
   theme pinned against the app's keeps a fixed canvas, the app's own base for
   that scheme. Headers, borders and the omitted-context rows are neutral tones
   of that canvas, like every other plate in the app. Variables resolve on the
   element carrying this style, so `var(--bg)` picks up the panel's own page. */
type DiffSurfaceStyle = CSSProperties & {
  [key: `--${string}`]: string;
  "--diffs-bg": string;
  "--diffs-bg-separator-override": string;
  "--review-file-border": string;
  "--review-file-header-bg": string;
  "--review-file-header-hover": string;
};
type DiffTheme = "light" | "dark";

function surface(
  canvas: string,
  ink: string,
  // Ink on white reads lighter than the same share of white on charcoal, so
  // dark takes a step more for the same visible edge.
  plate: number,
): DiffSurfaceStyle {
  const tone = (percent: number) =>
    `color-mix(in srgb, ${ink} ${percent}%, ${canvas})`;
  const number = tone(60);
  return {
    ...QUIET_DIFF_COLORS,
    "--diffs-bg": canvas,
    "--diffs-fg-number-override": number,
    "--diffs-fg-number-addition-override": number,
    "--diffs-fg-number-deletion-override": number,
    "--diffs-bg-separator-override": tone(plate),
    "--review-file-border": tone(10),
    "--review-file-header-bg": tone(plate),
    "--review-file-header-hover": tone(plate + 4),
    backgroundColor: canvas,
  };
}

const PLATE: Record<DiffTheme, number> = { light: 4, dark: 6 };

const PAGE_SURFACE: Record<DiffTheme, DiffSurfaceStyle> = {
  light: surface("var(--bg)", "var(--text)", PLATE.light),
  dark: surface("var(--bg)", "var(--text)", PLATE.dark),
};
const PINNED_SURFACE: Record<DiffTheme, DiffSurfaceStyle> = {
  light: surface(
    "var(--review-code-light)",
    "var(--review-code-dark)",
    PLATE.light,
  ),
  dark: surface(
    "var(--review-code-dark)",
    "var(--review-code-light)",
    PLATE.dark,
  ),
};

/** The diff's surface for a code theme shown inside an app theme. */
export function diffSurfaceStyle(
  codeTheme: DiffTheme,
  appTheme: DiffTheme,
): DiffSurfaceStyle {
  return codeTheme === appTheme
    ? PAGE_SURFACE[codeTheme]
    : PINNED_SURFACE[codeTheme];
}

/* The app's scrollbar inside the diff's shadow root. `scrollbar-color`
   inherits through the shadow boundary and `scrollbar-width` does not, so
   Chrome dropped Pierre's own ::-webkit-scrollbar styling for the platform's
   full-width bar, arrows and all, under every file. This is base-global's
   universal rule, which cannot reach in here. */
export const DIFF_SCROLLBAR_CSS = `
[data-code] {
  scrollbar-width: thin;
  scrollbar-color: var(--scrollbar-thumb) transparent;
}
`;

/* Phone and flush "unmodified lines" rows, closer to GitHub's app: one flat full-width
   band with a single expand icon and small type, instead of a rounded card
   with separate up and down buttons and a gap above and below. Tapping the
   label expands both ways, so the dropped down button loses nothing. Pierre
   applies this in its `unsafe` layer, after its own base styles. */
export const FLAT_SEPARATOR_CSS = `
[data-separator="line-info"] {
  height: 28px;
  margin-block: 0;
}
[data-separator="line-info"] [data-separator-wrapper] {
  padding-inline: 0;
  background-color: var(--diffs-bg-separator);
}
[data-separator="line-info"] [data-separator-wrapper] [data-expand-button],
[data-separator="line-info"] [data-separator-wrapper] [data-separator-content] {
  border: 0;
  border-radius: 0;
  background-color: transparent;
}
[data-expand-index] [data-separator-wrapper][data-separator-multi-button] {
  grid-template-columns: 32px auto;
}
[data-separator-wrapper][data-separator-multi-button] [data-expand-down] {
  display: none;
}
[data-separator="line-info"] [data-separator-content] {
  grid-column: auto;
  font-size: 12px;
}
[data-separator="line-info"] [data-unmodified-lines] {
  flex: 1 1 auto;
}
`;
