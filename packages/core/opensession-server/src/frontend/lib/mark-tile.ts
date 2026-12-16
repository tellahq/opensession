import * as stylex from "@stylexjs/stylex";
import { classString } from "../ui/sx";
import { corner, radius, weight } from "../ui/tokens.stylex";

/**
 * The mark a thing is led by: the small tile at the head of a Settings
 * section, a library entry, a connection row, a setup card. It carries either
 * a service's real logo or, for the things that are ours, a white glyph on a
 * coloured plate (components/GlyphTile).
 *
 * **The corner keys off the box.** A tile is rendered anywhere from 20px to
 * 40px, and one radius across that range cannot be right twice: the step that
 * is a soft corner at 40 is a circle at 20. The radius scale multiplies by
 * `--rf` (1.35 where the browser draws squircles), and the tile draws it as a
 * squircle.
 *
 * **The colours are the tiles' own.** They used to be derived from the accent
 * palette, whose hues are capped for chrome behind text, and on a plate they
 * read muddy. A mark is an identity for a row, so it has its own table: Apple's
 * system colours at the deep end, a gentle fade from the top, the same in both
 * themes, with white ink on every one.
 */

const styles = stylex.create({
  tile: {
    display: "flex",
    flexShrink: 0,
    alignItems: "center",
    justifyContent: "center",
    overflow: "hidden",
    fontWeight: weight.strong,
    ["cornerShape"]: corner.squircle,
  },
  // Per-corner longhands rather than `borderRadius`: a caller that lays the
  // tile's class over a primitive with its own corner (a SkeletonBar standing
  // in for a tile) wins on StyleX's longhand priority, not stylesheet order.
  sm: {
    borderTopLeftRadius: radius.sm,
    borderTopRightRadius: radius.sm,
    borderBottomLeftRadius: radius.sm,
    borderBottomRightRadius: radius.sm,
  },
  md: {
    borderTopLeftRadius: radius.control,
    borderTopRightRadius: radius.control,
    borderBottomLeftRadius: radius.control,
    borderBottomRightRadius: radius.control,
  },
  lg: {
    borderTopLeftRadius: radius.control,
    borderTopRightRadius: radius.control,
    borderBottomLeftRadius: radius.control,
    borderBottomRightRadius: radius.control,
  },
});

/** Sizes are px. The steps land near 43% of the box, which a squircle draws
 *  as an app icon's corner: the soft, continuous rounding of a macOS or iOS
 *  settings tile. A plain round corner falls back to about the same shape. */
export function markTileClass(size: number): string {
  return classString(
    styles.tile,
    size <= 24 ? styles.sm : size <= 32 ? styles.md : styles.lg,
  );
}

/**
 * A tile's lift: a hairline contact shadow and nothing wider. A coloured glow
 * hung under the tile pulled its weight below the box, so a label centred on
 * the tile read high beside it.
 */
export const MARK_TILE_LIFT = "0 0.5px 1px rgb(0 0 0 / 0.1)";

/**
 * Light end first, deep end second. Each deep end holds at least 2.2:1
 * against the white glyph, the contrast Apple's own system orange and green
 * carry under one; the light end is the gloss, not where the glyph's weight
 * sits. oklch.test.ts holds both.
 */
const MARK_RAMPS = {
  sky: ["#3d9bff", "#007aff"],
  indigo: ["#7a78ea", "#5856d6"],
  violet: ["#c47cf0", "#a550d8"],
  pink: ["#f468c6", "#db3aa8"],
  coral: ["#ff6a5f", "#ff3b30"],
  orange: ["#ffac30", "#ff9300"],
  green: ["#5ad673", "#30c04f"],
  teal: ["#5fcbe0", "#2fadc5"],
  gray: ["#a5a5aa", "#8e8e93"],
} as const satisfies Record<string, readonly [string, string]>;

export type MarkTone = keyof typeof MARK_RAMPS;

// SAFETY: Object.keys of a literal object returns exactly its own keys.
export const MARK_TONES = Object.keys(MARK_RAMPS) as MarkTone[];

/** Lit from straight above, as a macOS settings icon is. */
export function markTileGradient(tone: MarkTone): string {
  const [top, bottom] = MARK_RAMPS[tone];
  return `linear-gradient(180deg, ${top}, ${bottom})`;
}

/** The gloss over a glyph plate: a faint wash of light on its upper half, so
 *  the tile reads as a rounded object without a bright pool on top. */
export const MARK_TILE_GLOSS =
  "linear-gradient(180deg, rgb(255 255 255 / 0.16), rgb(255 255 255 / 0) 55%)";

/** A lit rim: a bright hairline along the top edge and a faint shade all
 *  round, so a plate keeps its edge on a page of nearly its own colour. */
export const MARK_TILE_RIM =
  "inset 0 1px 0 rgb(255 255 255 / 0.3), inset 0 0 0 0.5px rgb(0 0 0 / 0.06)";
