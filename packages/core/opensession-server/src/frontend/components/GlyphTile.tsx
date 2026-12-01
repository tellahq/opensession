import React from "react";
import {
  markTileClass,
  markTileGradient,
  markTileInk,
  markTileShadow,
  type MarkTone,
} from "../lib/mark-tile";

/**
 * One of our own glyphs on a coloured plate (lib/mark-tile): a Settings
 * section in the nav, a Library entry. White ink in both themes, because the
 * plate is a saturated colour either way and does not answer to the page.
 *
 * The glyph fills about 70% of the plate (the icons carry their own inset),
 * the proportion a macOS settings tile has.
 */
export function GlyphTile({
  tone,
  size,
  glyph,
}: {
  tone: MarkTone;
  size: number;
  glyph: React.ReactElement<{ size?: number }>;
}) {
  return (
    <span
      aria-hidden
      className={markTileClass(size)}
      style={{
        width: size,
        height: size,
        backgroundImage: markTileGradient(tone),
        color: "#fff",
        boxShadow: markTileShadow(markTileInk(tone)),
      }}
    >
      {React.cloneElement(glyph, { size: glyphSize(size) })}
    </span>
  );
}

/** 22 -> 16, 28 -> 20, 36 -> 20: the 20px icon step caps it. */
function glyphSize(size: number): number {
  return Math.min(20, Math.round(size * 0.72));
}
