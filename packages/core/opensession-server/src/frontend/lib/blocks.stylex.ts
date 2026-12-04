import * as stylex from "@stylexjs/stylex";

/**
 * Values only the rich blocks in a message measure (lib/*-block.ts, the
 * slides deck, the artifact frame, the callout and the stale-fence note).
 * Shared steps live in `ui/tokens.stylex.ts`; these are the ones no other
 * surface lines up against, kept at the values the blocks' stylesheets had.
 */
export const richBlock = stylex.defineConsts({
  /** A touch-first device with a coarse pointer: the blocks' controls grow
   *  to finger targets here (a phone-width desktop window does not). */
  coarse: "@media (hover: none) and (pointer: coarse)",
  /** Where the browser can trim a text box to its cap height. */
  textBoxTrim: "@supports (text-box: trim-both cap alphabetic)",
  capTrim: "trim-both cap alphabetic",

  // Shared by several blocks.
  touch44: "44px",
  control28: "28px",
  glyph14: "14px",
  glyph16: "16px",
  /** The well a diagram, chart, tree, slide deck or data grid sits in. */
  wellRadius: "calc(8px * var(--rf))",
  diagramCanvas: "var(--diagram-canvas)",
  /** The blocks' keyboard ring: the accent itself, not the accent ink. */
  focusAccent: "2px solid var(--accent)",
  focusOffset1: "1px",
  insetDivider: "inset 0 0 0 1px var(--divider)",
  lineRing: "0 0 0 1px var(--border)",
  sans: "var(--sans)",
  noteText: "12px",
  text11: "11px",
  faded40: "0.4",
  quarterTurn: "rotate(90deg)",

  // The stale-fence note: tucked up under its fence, a 44px reach on a phone.
  staleNoteTop: "-4px",
  staleHitBleed: "-8px",

  // Metrics.
  metricColumns: "repeat(auto-fill, minmax(150px, 1fr))",
  metricPadBottom: "9px",
  metricFigure: "22px",
  metricFigureLeading: "1.2",
  metricUnitHug: "-4px",

  // Callout.
  calloutTile: "22px",
  calloutTilePhone: "24px",
  calloutGapPhone: "11px",
  calloutTitleLeading: "1.4",

  // Math: display math a step up from the prose.
  mathSize: "1.1em",

  // Palette swatches and a hex codespan's chip.
  swatchWidth: "96px",
  swatchPhone: "calc((100% - 16px) / 3)",
  swatchTile: "56px",
  swatchLeading: "1.3",
  swatchLift: "140ms",
  liftUp: "translateY(-1px)",
  checkerboard:
    "linear-gradient(45deg, var(--bg-hover) 25%, transparent 25%), linear-gradient(-45deg, var(--bg-hover) 25%, transparent 25%), linear-gradient(45deg, transparent 75%, var(--bg-hover) 75%), linear-gradient(-45deg, transparent 75%, var(--bg-hover) 75%)",
  checkerSize: "12px 12px",
  checkerPosition: "0 0, 0 6px, 6px -6px, -6px 0",
  chipSize: "0.85em",
  chipGap: "0.4em",
  chipDrop: "-0.1em",

  // Quick replies: the composer's material, a pill as round as one line.
  composerSurface: "var(--composer-surface)",
  choiceEdge:
    "inset 0 0 0 1px color-mix(in srgb, var(--composer-border) 75%, transparent)",
  choiceEdgeLight:
    "inset 0 0 0 1px color-mix(in srgb, var(--floating-ring) 80%, transparent)",
  choiceHeight: "34px",
  choiceRadius: "17px",
  choiceRadiusPhone: "22px",
  choiceFade: "120ms",

  // File tree. Inside a message `.markdown ul` / `li > ul` give its lists
  // the prose list's indent and gaps (lib/tree-block.ts).
  treeIndent: "calc(6px + var(--md-tree-depth, 0) * 18px)",
  proseListIndent: "20px",
  proseItemGap: "3px",

  // Slides.
  slidePadStart: "28px",
  slidePadEnd: "44px",
  slidesDisabled: "0.35",
  slidesExpandedMax: "calc(85dvh - 200px)",
  dotBleedBlock: "-10px",
  dotBleedInline: "-6px",

  // JSON tree.
  jsonSize: "0.9em",
  jsonLeading: "1.55",
  jsonRow: "22px",
  jsonHeadCoarse: "52px",
  jsonView: "24px",
  jsonViewCoarse: "40px",
  jsonViewPad: "9px",
  viewsRadius: "calc(9px * var(--rf))",
  caretRadius: "calc(6px * var(--rf))",
  caretNudge: "-1px",
  caretNudgeIn: "1px",
  knobEdge: "0 0 0 1px var(--segmented-knob-edge)",
  codeWellLine: "var(--code-well-line)",
  /** Room for the copy and settings controls (base-markdown.css). */
  codePadRight: "80px",
  codePadRightCoarse: "104px",

  // Data grid.
  filterFlex: "1 1 120px",
  filterMax: "220px",
  tableScrollMax: "min(420px, 70vh)",
  sortGap: "3px",
  cellPadBlock: "5px",
  cellMin: "4em",
  cellMax: "24em",

  // Artifact.
  artifactHeadEnd: "64px",
  artifactHeadEndCoarse: "96px",
  artifactButtonRadius: "calc(10px * var(--rf))",
  grabberWidth: "36px",
  grabberHalfWidth: "-18px",
  grabberHalfHeight: "-2px",
  gripLit: "0.9",

  // Before/after.
  mediaRadius: "var(--radius-media)",
  mediaEdge: "var(--media-edge)",
  mediaEdgeWidth: "0.5px",
  mediaEdgeOffset: "-0.5px",
  mediaEdgeInset: "inset 0 0 0 0.5px var(--media-edge)",
  /** A transcript image's height cap (`.markdown img`). */
  stillCap: "360px",
  sizedStill:
    "min(100%, calc(var(--media-w) * 1px), calc(480px * var(--media-w) / var(--media-h)))",
  dividerHalf: "-1px",
  redWash: "linear-gradient(var(--red-soft), var(--red-soft))",
  greenWash: "linear-gradient(var(--green-soft), var(--green-soft))",
  modeHeight: "20px",
  hairlinePad: "1px",
  blendMax: "360px",
  blendRangeMin: "80px",
  /** The tile a picture that will not load becomes (lib/missing-still.ts). */
  missingStillMin: "88px",
  missingStillMax: "360px",
  /** Grows the 20px Try again to a 44px finger target. */
  missingStillHit: "-12px",
});

/**
 * A callout's tile ramps, light end then deep end: MARK_RAMPS in
 * lib/mark-tile.ts, the same in both themes so the white glyph holds.
 */
export const calloutRamp = stylex.defineConsts({
  grayTop: "#a3a6ae",
  grayDeep: "#73767e",
  noteTop: "#38bdf8",
  noteDeep: "#1a7cf0",
  tipTop: "#4cd668",
  tipDeep: "#22b04a",
  importantTop: "#b66dfa",
  importantDeep: "#8a3fe8",
  warningTop: "#ffa53a",
  warningDeep: "#f5731c",
  cautionTop: "#ff6b62",
  cautionDeep: "#e8343f",
  /** The gloss over the ramp. */
  plate:
    "radial-gradient(130% 90% at 50% 0%, rgb(255 255 255 / 0.34), rgb(255 255 255 / 0) 62%), linear-gradient(165deg, var(--callout-tile-top), var(--callout-tile-deep))",
  /** A lit rim, a contact shadow and a glow in the deep colour. */
  plateShadow:
    "inset 0 1px 0 rgb(255 255 255 / 0.42), inset 0 0 0 0.5px rgb(255 255 255 / 0.2), 0 1px 2px rgb(0 0 0 / 0.08), 0 5px 14px -6px color-mix(in srgb, var(--callout-tile-deep) 50%, transparent)",
  glyphShadow: "drop-shadow(0 0.5px 0.5px rgb(0 0 0 / 0.22))",
});

/**
 * The JSON tree's value inks: shiki's own for JSON, github-dark-default and
 * github-light-default (`support.type.property-name.json`, `string`,
 * `constant`), pinned by json-tree-block.test.ts. They are the one place
 * these hexes are written.
 */
export const jsonInk = stylex.defineConsts({
  keyDark: "#7ee787",
  keyLight: "#116329",
  stringDark: "#a5d6ff",
  stringLight: "#0a3069",
  constantDark: "#79c0ff",
  constantLight: "#0550ae",
});

/**
 * Terminal output's sixteen base colours. A transcript's red is the app's red
 * in both themes. The two greys have no semantic token of their own:
 * terminals use black and bright black as dim ink, and white as slightly
 * quieter than default, so they map onto the well's own ink ramp rather than
 * onto a page colour that would vanish against the well. Bright variants lean
 * toward the text colour, which brightens them on dark and deepens them on
 * light: what "bright" has to mean for ink on a white well.
 */
export const ansi = stylex.defineConsts({
  black: "var(--code-well-gutter)",
  red: "var(--red)",
  green: "var(--green)",
  yellow: "var(--yellow)",
  blue: "var(--blue)",
  magenta: "var(--purple)",
  cyan: "var(--tool-web)",
  white: "var(--code-well-ink)",
  brightBlack: "var(--text-faint)",
  brightRed: "color-mix(in srgb, var(--red) 78%, var(--text))",
  brightGreen: "color-mix(in srgb, var(--green) 78%, var(--text))",
  brightYellow: "color-mix(in srgb, var(--yellow) 78%, var(--text))",
  brightBlue: "color-mix(in srgb, var(--blue) 78%, var(--text))",
  brightMagenta: "color-mix(in srgb, var(--purple) 78%, var(--text))",
  brightCyan: "color-mix(in srgb, var(--tool-web) 78%, var(--text))",
  brightWhite: "var(--text)",
  dimOpacity: "0.6",
});

/** A palette swatch: its tile lifts with the swatch's hover, its value turns
 *  green while `data-copied`. */
export const paletteSwatchMarker = stylex.defineMarker();
/** A file tree row: its caret turns with the row's `aria-expanded`. */
export const treeRowMarker = stylex.defineMarker();
/** A slide deck's wrap: its stage caps under `data-expanded`. */
export const slidesMarker = stylex.defineMarker();
/** A data grid's copy button: its check swaps in under `data-copied`. */
export const tableCopyMarker = stylex.defineMarker();
/** An artifact's wrap: its frame lets the pointer through under
 *  `data-resizing`. */
export const artifactMarker = stylex.defineMarker();
/** A comparison's figure: its parts follow its `data-mode` and hover. */
export const compareMarker = stylex.defineMarker();
