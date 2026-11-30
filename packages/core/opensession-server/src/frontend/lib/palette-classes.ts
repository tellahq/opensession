import { cn } from "../ui/cn";
import { paletteIconButtonClass } from "../ui/palette-icon-button";

/**
 * Shared Tailwind class maps for the `palette-*` family — the quiet icon
 * button and the model/effort pill that the composer toolbar and the
 * new-session palette footer both build their rows out of.
 *
 * Every class is spelled out in full, literal text: Tailwind scans source as
 * text, so an interpolated class is never generated. Combine these through
 * `cn()`, so a caller's utility replaces the one it overrides.
 */

/* ── The quiet icon button ────────────────────────────────────────
   The `PaletteIconButton` primitive (ui/palette-icon-button) owns it: a 40px
   target around the glyph, painting a 32px circular wash. This string is the
   same optics for a control that has to stay a plain element, plus the
   phone's 20px glyph. */
export const paletteIconBtn = cn(
  paletteIconButtonClass(),
  "phone:[&_svg]:size-5",
);

/* ── The model/effort pill ────────────────────────────────────────
   ModelEffortSelect's trigger, in the composer toolbar and in the new-session
   palette footer. It stays a pill: it is a text readout you can change, not a
   plate you press.

   `rounded-full`, not `rounded-capsule`: this control has never been a
   squircle — the stylesheet said a bare `border-radius: 999px` with no
   `corner-shape`, and the class is not in base.css's explicit squircle list.
   `rounded-capsule` would opt it IN and change the corner.

   The border is transparent, which is the rendered state rather than a
   change: ModelEffortSelect's own trigger string already carried
   `border-transparent` ("quiet pill: no outline at rest, hover state only"),
   and as a utility it outranked the stylesheet's `var(--border)` on source
   order. Written out here so the constant describes what actually paints. */
export const palettePill =
  "relative inline-flex min-h-8 max-w-45 items-center gap-1.5 rounded-full border border-transparent px-3 py-1 text-label font-medium text-dim transition-[background,border-color,color] hover:bg-hover hover:text-fg disabled:cursor-default disabled:opacity-55";
