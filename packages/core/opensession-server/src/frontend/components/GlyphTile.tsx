import React, { useSyncExternalStore } from "react";
import {
  MARK_TILE_GLOSS,
  MARK_TILE_LIFT,
  MARK_TILE_RIM,
  markTileClass,
  markTileGradient,
  type MarkTone,
} from "../lib/mark-tile";

/**
 * One of our own glyphs on a coloured plate (lib/mark-tile): a Settings
 * section in the nav, a Library entry. White ink in both themes, because the
 * plate is a saturated colour either way and does not answer to the page.
 *
 * The glyph fills about 70% of the plate (the icons carry their own inset),
 * the proportion a macOS settings tile has.
 *
 * Under the Calm style (lib/glass-pref) there is no plate: the plain glyph
 * at the app's stroke, in the same box, as the minibar's flat glyphs. It is
 * the row's ink at partial opacity, a step lighter than the label beside it,
 * so the tinted window behind shows through and it takes the theme's hue.
 */
export function GlyphTile({
  tone,
  size,
  glyph,
}: {
  tone: MarkTone;
  size: number;
  glyph: React.ReactElement<{ size?: number; style?: React.CSSProperties }>;
}) {
  const calm = useCalm();
  if (calm)
    return (
      <span
        aria-hidden
        className={markTileClass(size)}
        style={{ width: size, height: size, opacity: 0.62 }}
      >
        {React.cloneElement(glyph, { size: size <= 28 ? 20 : 22 })}
      </span>
    );
  return (
    <span
      aria-hidden
      // The 2px stroke the icon set draws here (components/icons.tsx): a
      // weight up from the app's 1.5, as a white line on a bright plate reads
      // thinner than on paper.
      data-glyph-tile=""
      className={markTileClass(size)}
      style={{
        width: size,
        height: size,
        backgroundImage: `${MARK_TILE_GLOSS}, ${markTileGradient(tone)}`,
        color: "#fff",
        boxShadow: `${MARK_TILE_RIM}, ${MARK_TILE_LIFT}`,
      }}
    >
      {/* A hairline of shade under the glyph keeps it crisp on the light
          end of the ramp. */}
      {React.cloneElement(glyph, {
        size: glyphSize(size),
        style: { filter: "drop-shadow(0 0.5px 0.5px rgb(0 0 0 / 0.22))" },
      })}
    </span>
  );
}

/** 22 -> 16, 28 -> 20, 36 -> 20: the 20px icon step caps it. */
function glyphSize(size: number): number {
  return Math.min(20, Math.round(size * 0.72));
}

/**
 * Whether the page wears the Calm style: `data-calm` on <html>, which
 * lib/glass-pref sets from the preference (and index.html before first
 * paint). Read from the attribute rather than the preference store so this
 * component has no import-time effects: the palette and its tests import it
 * without a browser.
 */
function useCalm(): boolean {
  return useSyncExternalStore(subscribeCalm, readCalm, () => false);
}

function readCalm(): boolean {
  return document.documentElement.hasAttribute("data-calm");
}

function subscribeCalm(onChange: () => void): () => void {
  const observer = new MutationObserver(onChange);
  observer.observe(document.documentElement, {
    attributes: true,
    attributeFilter: ["data-calm"],
  });
  return () => observer.disconnect();
}
