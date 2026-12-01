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
 * read muddy. A mark is an identity for a row, so it has its own table: bright
 * two-stop ramps in the spirit of macOS settings icons, the same in both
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
    borderTopLeftRadius: radius.md,
    borderTopRightRadius: radius.md,
    borderBottomLeftRadius: radius.md,
    borderBottomRightRadius: radius.md,
  },
  md: {
    borderTopLeftRadius: radius.control,
    borderTopRightRadius: radius.control,
    borderBottomLeftRadius: radius.control,
    borderBottomRightRadius: radius.control,
  },
  lg: {
    borderTopLeftRadius: radius.lg,
    borderTopRightRadius: radius.lg,
    borderBottomLeftRadius: radius.lg,
    borderBottomRightRadius: radius.lg,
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
 * A tile's lift: a hairline contact shadow plus a wider glow in the tile's own
 * colour. The tinted half is what makes a mark read as lit rather than as a
 * sticker. A neutral drop shadow under a saturated plate greys the air around
 * it. Kept under 30% so a grid of marks does not haze.
 */
export function markTileShadow(color: string): string {
  return [
    "0 1px 2px rgba(0, 0, 0, 0.08)",
    `0 5px 14px -6px color-mix(in srgb, ${color} 50%, transparent)`,
  ].join(", ");
}

/**
 * Light end first, deep end second. Each deep end holds at least 2.2:1
 * against the white glyph, the contrast Apple's own system orange and green
 * carry under one; the light end is the gloss, not where the glyph's weight
 * sits. oklch.test.ts holds both.
 */
const MARK_RAMPS = {
  sky: ["#38bdf8", "#1a7cf0"],
  indigo: ["#7f86ff", "#4f4ee6"],
  violet: ["#b66dfa", "#8a3fe8"],
  pink: ["#f45bd4", "#d02db4"],
  coral: ["#ff6b62", "#e8343f"],
  orange: ["#ffa53a", "#f5731c"],
  green: ["#4cd668", "#22b04a"],
  teal: ["#3fd0d0", "#0fa3b8"],
  gray: ["#a3a6ae", "#73767e"],
} as const satisfies Record<string, readonly [string, string]>;

export type MarkTone = keyof typeof MARK_RAMPS;

// SAFETY: Object.keys of a literal object returns exactly its own keys.
export const MARK_TONES = Object.keys(MARK_RAMPS) as MarkTone[];

/** Lit from the top, a few degrees off vertical. */
export function markTileGradient(tone: MarkTone): string {
  const [top, bottom] = MARK_RAMPS[tone];
  return `linear-gradient(165deg, ${top}, ${bottom})`;
}

/** The deep end of the ramp. It is what `markTileShadow` wants: the glow
 *  belongs under the weight of the plate, not under the light on it. */
export function markTileInk(tone: MarkTone): string {
  return MARK_RAMPS[tone][1];
}

/** The gloss over a glyph plate: a soft pool of light on its upper half, so
 *  the tile reads as a lit, rounded object rather than a flat swatch. */
export const MARK_TILE_GLOSS =
  "radial-gradient(130% 90% at 50% 0%, rgb(255 255 255 / 0.34), rgb(255 255 255 / 0) 62%)";

/** A lit rim: a bright hairline along the top edge and a faint one all round. */
export const MARK_TILE_RIM =
  "inset 0 1px 0 rgb(255 255 255 / 0.42), inset 0 0 0 0.5px rgb(255 255 255 / 0.2)";
