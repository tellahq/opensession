import * as stylex from "@stylexjs/stylex";

/**
 * Values only rendered markdown measures: the prose ladder, the code well and
 * the inline code capsule, the media caps, the reference chips, and the
 * composer's live tints. The shared scales live in ui/tokens.stylex.ts; a
 * value lands here when nothing outside markdown lines up against it.
 */

/** The prose ladder: leading, the code size, and the prose weight. */
export const prose = stylex.defineConsts({
  /** Running text reads one step below the app's medium (see
   *  lib/markdown-classes.ts, `root`). */
  weight: "450",
  /** A teammate mention carries a little more weight than its sentence. */
  mentionWeight: "560",
  leadHeading: "1.25",
  leadNote: "1.375",
  leadCode: "1.55",
  /** The automated-review preview's long-form leading. */
  leadReview: "1.5",
  /** A `.md` document's open leading. */
  leadDoc: "1.7",
  /** A reference chip's own line box, so the paragraph's 24px does not pad
   *  the pill out. */
  leadChip: "1.15",
  leadNone: "1",
  /** Code in prose lands on the label size beside 15px body text (13px). */
  code: "calc(13em / 15)",
  /** A session or automation chip, and a raw id label, sit a touch small. */
  chip: "0.95em",
  sub: "0.78em",
  /** The details disclosure's chevron, a `›` glyph. */
  disclosure: "17px",
  /** The initial in a person chip with no face. */
  initial: "10px",
});

/** Geometry of blocks and chips inside rendered markdown. */
export const mdSize = stylex.defineConsts({
  px1: "1px",
  px3: "3px",
  px5: "5px",
  px7: "7px",
  px9: "9px",
  px11: "11px",
  px22: "22px",
  px28: "28px",
  px36: "36px",
  px40: "40px",
  px52: "52px",
  /** A one-sided half-pixel, the media edge drawn inside the box. */
  half: "0.5px",
  halfIn: "-0.5px",
  /** The inline code capsule's padding. */
  codePad: "1.5px 6px",
  /** The reference chips' padding: more room over the caps than under the
   *  baseline, more after the label than before the glyph. */
  chipPad: "2.5px 7px 1px 4.5px",
  /** A person chip leads with a face, which carries no air of its own. */
  personPadStart: "5.5px",
  /** The zero-width run that hands a chip its label's baseline cancels the
   *  gap it opens. */
  chipBaselineGap: "-4px",
  glyph: "16px",
  face: "14px",
  dot: "8px",
  dotRound: "50%",
  lift: "translateY(-1px)",
  /** The doc task checkbox is centred on the first line: a body line is
   *  1.7 of the body size, the box 16px. */
  taskDrop: "calc((var(--type-body) * 1.7 - 16px) / 2)",
  /** A doc task's text clears the checkbox hung in its indent. */
  taskPad: "26px",
  taskEdge: "1.5px",
  /** How far a doc task list pulls its checkbox into the bullet's gutter. */
  taskHang: "-22px",
  checkMask: "12px",
  /** Right padding a fence keeps clear of its copy and settings controls. */
  codePadRight: "80px",
  codePadRightTouch: "104px",
  /** The well's left padding, the diff wash's bleed. */
  codePadLeft: "12px",
  settingsWidth: "min(280px, calc(100vw - 24px))",
  /** The wrap switch: a 44×20 track with a 26×16 knob that travels 14px. */
  switchTrack: "20px",
  switchKnobWidth: "26px",
  switchKnobHeight: "16px",
  switchTravel: "14px 0",
  /** Media caps: inline, a figure, a figure on a phone. */
  mediaCap: "360px",
  figureCap: "480px",
  figureCapPhone: "400px",
  embedMax: "720px",
  gridTile: "repeat(auto-fill, minmax(150px, 1fr))",
  gridTilePhone: "repeat(2, minmax(0, 1fr))",
  /** A still whose size the server read holds its box from first paint. */
  sizedWidth:
    "min(100%, calc(var(--media-w) * 1px), calc(var(--media-cap) * var(--media-w) / var(--media-h)))",
  sizedRatio: "var(--media-w) / var(--media-h)",
  chartMin: "24px",
  /** A prose column's floor on a phone. */
  proseCellFloor: "10em",
  /** A wide table breaks out of the column on a wide window. */
  wideTable: "min(calc(100% + 120px), calc(100vw - 80px))",
  /** A `.md` document's reading measure, and how wide its code may break out. */
  docMeasure: "680px",
  codeMeasure: "max(100%, min(1040px, 100cqw))",
  codeMeasureOffset: "calc((100% - var(--code-measure)) / 2)",
  /** The composer's mention wash, reaching past the name into its spaces. */
  mentionReach: "-2px -5px",
  faceSlot: "0.8em",
  faceSlotLeft: "-1px",
  sidGlyph: "1.25em",
  titleGlyph: "1.1em",
  centerY: "translateY(-50%)",
  center: "translate(-50%, -50%)",
  half50: "50%",
  rotateOpen: "rotate(90deg)",
  /** The streaming caret. */
  caretWidth: "7px",
  caretHeight: "14px",
  caretDrop: "-2px",
});

/** Colours only markdown paints. */
export const mdColor = stylex.defineConsts({
  /** The code well, below every surface in dark. */
  well: "#0c0c10",
  /** In light a translucent ink, a fixed step below any surface it lands on. */
  wellLight: "rgba(0, 0, 0, 0.055)",
  wellEdgeLight: "rgba(0, 0, 0, 0.1)",
  wellInkLight: "#1f2328",
  /** The inline code capsule, tinted with its own ink. */
  chipWash: "rgba(221, 225, 240, 0.07)",
  chipWashHover: "rgba(221, 225, 240, 0.13)",
  chipInk: "#dde1f0",
  chipWashLight: "rgba(149, 59, 57, 0.09)",
  chipWashHoverLight: "rgba(149, 59, 57, 0.16)",
  chipInkLight: "#953b39",
  /** The composer's live code tints. */
  cmpCode: "rgba(255, 255, 255, 0.09)",
  cmpCodeInk: "#e8b3b9",
  cmpCodeLight: "rgba(149, 59, 57, 0.1)",
  cmpFence: "rgba(255, 255, 255, 0.06)",
  cmpFenceLight: "rgba(0, 0, 0, 0.05)",
  accent6: "color-mix(in srgb, var(--accent) 6%, transparent)",
  accent12: "color-mix(in srgb, var(--accent) 12%, transparent)",
  accent20: "color-mix(in srgb, var(--accent) 20%, transparent)",
  accent22: "color-mix(in srgb, var(--accent) 22%, transparent)",
  accent26: "color-mix(in srgb, var(--accent) 26%, transparent)",
  accent45: "color-mix(in srgb, var(--accent) 45%, transparent)",
  green20: "color-mix(in srgb, var(--green) 20%, transparent)",
  purple12: "color-mix(in srgb, var(--purple) 12%, transparent)",
  purple20: "color-mix(in srgb, var(--purple) 20%, transparent)",
  red18: "color-mix(in srgb, var(--red) 18%, transparent)",
  yellow20: "color-mix(in srgb, var(--yellow) 20%, transparent)",
  underline40: "color-mix(in srgb, currentColor 40%, transparent)",
  underline55: "color-mix(in srgb, currentColor 55%, transparent)",
  media: "#000",
  mediaEdge: "var(--media-edge)",
  diagram: "var(--diagram-canvas)",
  diagramButton: "color-mix(in srgb, var(--diagram-canvas) 85%, transparent)",
  /** The hover wash laid over a well button's own fill. */
  hoverLayer: "linear-gradient(var(--hover), var(--hover))",
  puck: "rgba(0, 0, 0, 0.55)",
  puckHover: "rgba(0, 0, 0, 0.75)",
  glassBlock: "var(--glass-block)",
  bg: "var(--bg)",
  sessionDot: "var(--session-dot)",
});

/** Shadows only markdown casts. */
export const mdShadow = stylex.defineConsts({
  /** The code settings popup: ui/popover's material by hand. */
  settings:
    "0 2px 6px -2px color-mix(in srgb, black 5%, transparent), 0 10px 28px -8px color-mix(in srgb, black 10%, transparent), 0 0 0 1px color-mix(in srgb, var(--floating-ring) 65%, transparent)",
  knob: "0 1px 3px color-mix(in srgb, var(--text) 22%, transparent), 0 0 0 1px color-mix(in srgb, var(--text) 7%, transparent)",
  faceEdge: "inset 0 0 0 1px color-mix(in srgb, var(--text) 14%, transparent)",
  attachment:
    "4px 0 0 color-mix(in srgb, var(--accent) 12%, transparent), -4px 0 0 color-mix(in srgb, var(--accent) 12%, transparent)",
  sessionPill: "4px 0 0 var(--hover), -4px 0 0 var(--hover)",
  sessionPillHover: "4px 0 0 var(--hover-strong), -4px 0 0 var(--hover-strong)",
});

/** The composer's session glyphs, painted as a mask into a text slot. */
export const mdGlyph = stylex.defineConsts({
  session:
    "url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='%23000' stroke-width='1.5' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='M6.75 5.25H17.25C18.3546 5.25 19.25 6.14543 19.25 7.25V14.25C19.25 15.3546 18.3546 16.25 17.25 16.25H11.25L7.25 19.25V16.25H6.75C5.64543 16.25 4.75 15.3546 4.75 14.25V7.25C4.75 6.14543 5.64543 5.25 6.75 5.25Z'/%3E%3C/svg%3E\")",
  archived:
    "url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='%23000' stroke-width='1.5' stroke-linecap='round' stroke-linejoin='round'%3E%3Crect x='4' y='4.75' width='16' height='4' rx='1'/%3E%3Cpath d='M5.5 8.75V17.25C5.5 18.3546 6.39543 19.25 7.5 19.25H16.5C17.6046 19.25 18.5 18.3546 18.5 17.25V8.75'/%3E%3Cpath d='M10 12.25H14'/%3E%3C/svg%3E\")",
  check:
    "url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 16 16'%3E%3Cpath d='M4 8.2l2.6 2.6L12 5.4' fill='none' stroke='black' stroke-width='2' stroke-linecap='round' stroke-linejoin='round'/%3E%3C/svg%3E\")",
});

export const mdMedia = stylex.defineConsts({
  /** A touch screen with no hover: the code controls grow to 44px. */
  coarse: "@media (hover: none) and (pointer: coarse)",
  /** Wide enough for a wide table to break out of the column. */
  wide: "@media (min-width: 1100px)",
});

/** Small one-off numbers markdown needs. */
export const mdMisc = stylex.defineConsts({
  radiusMedia: "var(--radius-media)",
  sans: "var(--sans)",
  /** The expand puck rests a little quiet over a picture. */
  puckOpacity: "0.75",
  /** The smart table's Copy CSV pill fades in this fast. */
  fade: "120ms",
  nudgeUp: "-2px",
  /** The streaming caret blinks once a second, reduced motion included. */
  caretBlink: "1s",
  ratio16x9: "16 / 9",
});
