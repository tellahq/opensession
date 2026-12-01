import * as stylex from "@stylexjs/stylex";

/**
 * Lengths and markers only the integrations and accounts area measures:
 * the organization switcher, Connections, model providers, the setup dialogs
 * and the GitHub app flows. Shared scales live in ui/tokens.stylex.ts.
 */

/** The organization switcher and the organizations dialog. */
export const organizationSize = stylex.defineConsts({
  /** The organization mark in the minibar's 30px tile. */
  minibarMark: "30px",
  /** The sidebar row's mark slot: the sidebar's 22px glyph rail. */
  rowMark: "22px",
  /** A row's organization mark in the manage dialog. */
  dialogMark: "28px",
  /** The switcher menu: wide enough for a name over a status line
   *  (Tailwind's `min-w-menu-wide`). */
  menuMinWidth: "240px",
  /** The add and manage buttons on the menu's Organizations label. */
  labelAction: "28px",
});

/** The sidebar row that opens the organization menu: its chevron firms up
 *  with the row's hover. */
export const organizationRowMarker = stylex.defineMarker();

/** The GitHub App setup steps' guide tooltips (GithubManifestSetup). */
export const githubGuide = stylex.defineConsts({
  /** The guide illustration's width. */
  width: "400px",
  /** Never wider than the window, less a 16px margin each side. */
  maxWidth: "calc(100vw - 32px)",
  /** The tooltip chip around it: the guide plus the chip's 8px padding and a
   *  little air. */
  chipMaxWidth: "424px",
  /** The guide's edge: the tooltip's own ring colour. */
  ring: "var(--tooltip-ring)",
  /** The four dots between the GitHub and Open Session marks. */
  dot: "4px",
  /** Those two marks. */
  mark: "48px",
});

/** The Slack setup's generated manifest (SlackManifestGuide). */
export const slackManifest = stylex.defineConsts({
  /** The JSON preview scrolls past this. */
  maxHeight: "288px",
});

/** The code.storage connection (CodeStorageConfiguration). */
export const codeStorage = stylex.defineConsts({
  /** The connection text wraps under the chip below this width. */
  headMinWidth: "192px",
  /** The webhook secret truncates past this. */
  secretMaxWidth: "340px",
});

/** The Security page (Security). */
export const security = stylex.defineConsts({
  /** The run glyph draws at 14px: CheckStatusIcon's 16px glyph, scaled. */
  runGlyphScale: "0.875",
  /** The interactive-mode option when the scope does not allow it. */
  unavailableOpacity: "0.5",
});

/** The Apple mobile integration row (AppleMobileIntegration). */
export const appleMobile = stylex.defineConsts({
  /** The row's text wraps under its button below this width. */
  rowTextMinWidth: "224px",
});

/** Connections: MCP rows and the GitHub accounts card (Connections). */
export const connections = stylex.defineConsts({
  /** A GitHub row's leading slot: the 30px brand tile, or the 28px avatar
   *  centred in the same box so the text column does not move. */
  rowMark: "30px",
  /** An environment variable named inline in meta copy, a touch smaller
   *  than the words around it. */
  inlineCodeSize: "0.92em",
});
